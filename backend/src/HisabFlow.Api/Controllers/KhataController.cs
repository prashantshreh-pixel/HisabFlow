using HisabFlow.Api.Filters;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.Common.Models;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HisabFlow.Api.Controllers;

/// <summary>
/// Digital Khata (Customer Credit Ledger) &amp; Settlement endpoints backed by EF Core
/// with atomic balance updates and immutable append-only ledger rows.
/// </summary>
[ApiController]
[Route("api/khata")]
[Route("api/v1/khata")]
[Authorize(Roles = "ADMIN,MANAGER,CASHIER")]
public class KhataController : ControllerBase
{
    private readonly IKhataService _khataService;

    public KhataController(IKhataService khataService)
    {
        _khataService = khataService;
    }

    /// <summary>
    /// Lists active Khata customers with market receivable totals, sorted by highest due balance by default.
    /// Supports search by customer name, phone, RFID tag, or address.
    /// </summary>
    [HttpGet("customers")]
    [ProducesResponseType(typeof(KhataOverviewResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<KhataOverviewResponseDto>> GetCustomersOverview(
        [FromQuery] string? search = null,
        [FromQuery] string? filter = "all",
        [FromQuery] string? sortBy = "balance_desc",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var overview = await _khataService.GetCustomerOverviewAsync(
            search,
            filter,
            sortBy,
            page,
            pageSize,
            cancellationToken);

        return Ok(overview);
    }

    /// <summary>
    /// Returns the live ledger summary for a single customer.
    /// </summary>
    [HttpGet("customers/{customerId:guid}/summary")]
    [ProducesResponseType(typeof(CustomerLedgerSummaryDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CustomerLedgerSummaryDto>> GetCustomerSummary(
        Guid customerId,
        CancellationToken cancellationToken = default)
    {
        var summary = await _khataService.GetCustomerSummaryAsync(customerId, cancellationToken);
        if (summary == null)
        {
            throw new KeyNotFoundException($"Customer with ID '{customerId}' was not found.");
        }

        return Ok(summary);
    }

    /// <summary>
    /// Returns paginated immutable transaction history for a specific customer, ordered newest-first.
    /// </summary>
    [HttpGet("customers/{customerId:guid}/transactions")]
    [ProducesResponseType(typeof(PagedResult<KhataTransactionDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PagedResult<KhataTransactionDto>>> GetCustomerTransactions(
        Guid customerId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] KhataEntryType? entryType = null,
        CancellationToken cancellationToken = default)
    {
        var transactions = await _khataService.GetCustomerTransactionsAsync(
            customerId,
            page,
            pageSize,
            entryType,
            cancellationToken);

        return Ok(transactions);
    }

    /// <summary>
    /// Atomically appends an immutable Khata ledger entry (CreditSale, PaymentReceived, or Adjustment)
    /// and updates Customer.CurrentBalance inside an ACID database transaction.
    /// </summary>
    [HttpPost("entries")]
    [Idempotent]
    [ProducesResponseType(typeof(KhataTransactionDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<KhataTransactionDto>> CreateEntry(
        [FromBody] CreateKhataEntryRequest request,
        CancellationToken cancellationToken = default)
    {
        var transaction = await _khataService.CreateEntryAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, transaction);
    }

    /// <summary>
    /// Atomically settles a full or partial Khata payment, updates Customer.CurrentBalance,
    /// appends a PaymentReceived ledger row, and returns a settlement receipt payload.
    /// </summary>
    [HttpPost("settle")]
    [Idempotent]
    [ProducesResponseType(typeof(KhataSettlementReceiptDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<KhataSettlementReceiptDto>> SettlePayment(
        [FromBody] SettleKhataPaymentRequest request,
        CancellationToken cancellationToken = default)
    {
        var receipt = await _khataService.SettlePaymentAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, receipt);
    }
}
