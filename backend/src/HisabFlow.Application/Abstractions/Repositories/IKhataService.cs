using HisabFlow.Application.Common.Models;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;

namespace HisabFlow.Application.Abstractions.Repositories;

public interface IKhataService
{
    Task<KhataOverviewResponseDto> GetCustomerOverviewAsync(
        string? search = null,
        string? filter = null,
        string? sortBy = "balance_desc",
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default);

    Task<CustomerLedgerSummaryDto?> GetCustomerSummaryAsync(
        Guid customerId,
        CancellationToken cancellationToken = default);

    Task<PagedResult<KhataTransactionDto>> GetCustomerTransactionsAsync(
        Guid customerId,
        int page = 1,
        int pageSize = 20,
        KhataEntryType? entryType = null,
        CancellationToken cancellationToken = default);

    Task<KhataTransactionDto> CreateEntryAsync(
        CreateKhataEntryRequest request,
        CancellationToken cancellationToken = default);

    Task<KhataSettlementReceiptDto> SettlePaymentAsync(
        SettleKhataPaymentRequest request,
        CancellationToken cancellationToken = default);
}
