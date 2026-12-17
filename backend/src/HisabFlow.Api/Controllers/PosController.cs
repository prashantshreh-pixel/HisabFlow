using HisabFlow.Api.Filters;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HisabFlow.Api.Controllers;

/// <summary>
/// Fast Barcode POS Lookup, Quick Product Registration, and Atomic POS Checkout &amp; Stock Deduction.
/// </summary>
[ApiController]
[Route("api/pos")]
[Route("api/v1/pos")]
[Authorize(Roles = "ADMIN,MANAGER,CASHIER")]
public class PosController : ControllerBase
{
    private readonly IPosCheckoutService _posService;

    public PosController(IPosCheckoutService posService)
    {
        _posService = posService;
    }

    /// <summary>
    /// Indexed sub-50ms local barcode lookup for high-speed keyboard-wedge / laser POS scanners.
    /// </summary>
    [HttpGet("/api/products/by-barcode/{barcode}")]
    [HttpGet("/api/v1/products/by-barcode/{barcode}")]
    [ProducesResponseType(typeof(PosProductLookupDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PosProductLookupDto>> GetProductByBarcode(
        string barcode,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(barcode))
        {
            return BadRequest(new { message = "Barcode cannot be empty." });
        }

        var product = await _posService.GetProductByBarcodeAsync(barcode, cancellationToken);
        if (product == null)
        {
            return NotFound(new
            {
                found = false,
                barcode = barcode.Trim(),
                message = $"No active product found for barcode '{barcode.Trim()}'."
            });
        }

        return Ok(product);
    }

    /// <summary>
    /// Quickly registers an unknown barcode scanned at the POS terminal and seeds initial stock.
    /// </summary>
    [HttpPost("products")]
    [Idempotent]
    [ProducesResponseType(typeof(PosProductLookupDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<PosProductLookupDto>> QuickCreateProduct(
        [FromBody] QuickCreatePosProductRequest request,
        CancellationToken cancellationToken = default)
    {
        var created = await _posService.QuickCreateProductAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, created);
    }

    /// <summary>
    /// Atomically validates stock, deducts Product.StockQuantity, logs StockMovement entries,
    /// creates the SaleInvoice, and posts a CreditSale entry to Khata when PaymentMethod == Khata.
    /// </summary>
    [HttpPost("checkout")]
    [Idempotent]
    [ProducesResponseType(typeof(PosInvoiceDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PosInvoiceDto>> Checkout(
        [FromBody] PosCheckoutRequest request,
        CancellationToken cancellationToken = default)
    {
        var invoice = await _posService.CheckoutAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, invoice);
    }

    /// <summary>
    /// Retrieves a POS sale invoice by ID for 58mm thermal receipt printing.
    /// </summary>
    [HttpGet("invoices/{id:guid}")]
    [ProducesResponseType(typeof(PosInvoiceDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PosInvoiceDto>> GetInvoiceById(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        var invoice = await _posService.GetInvoiceByIdAsync(id, cancellationToken);
        if (invoice == null)
        {
            throw new KeyNotFoundException($"POS invoice '{id}' was not found.");
        }

        return Ok(invoice);
    }

    /// <summary>
    /// Lists recent POS invoices.
    /// </summary>
    [HttpGet("invoices/recent")]
    [ProducesResponseType(typeof(IReadOnlyList<PosInvoiceDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<PosInvoiceDto>>> GetRecentInvoices(
        [FromQuery] int count = 25,
        CancellationToken cancellationToken = default)
    {
        var invoices = await _posService.GetRecentInvoicesAsync(count, cancellationToken);
        return Ok(invoices);
    }
}
