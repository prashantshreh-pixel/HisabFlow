using HisabFlow.Application.Common.Models;
using HisabFlow.Domain.Enums;

namespace HisabFlow.Application.DTOs;

public record CreateKhataEntryRequest(
    Guid CustomerId,
    KhataEntryType EntryType,
    decimal Amount,
    PaymentMethod PaymentMethod = PaymentMethod.Cash,
    string? ReferenceNumber = null,
    string? Notes = null
);

public record SettleKhataPaymentRequest(
    Guid CustomerId,
    decimal Amount,
    PaymentMethod PaymentMethod = PaymentMethod.Cash,
    string? ReferenceNumber = null,
    string? Notes = null
);

public record CustomerLedgerSummaryDto(
    Guid CustomerId,
    string Name,
    string Phone,
    string? Address,
    string? RfidTag,
    decimal CreditLimit,
    decimal CurrentBalance,
    decimal TotalCreditGiven,
    decimal TotalPaymentsReceived,
    int TransactionCount,
    bool IsOverLimit,
    DateTime? LastTransactionAt,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public record KhataTransactionDto(
    Guid Id,
    Guid CustomerId,
    string CustomerName,
    string CustomerPhone,
    string? CustomerRfidTag,
    KhataEntryType EntryType,
    decimal Amount,
    decimal SignedDelta,
    decimal BalanceBefore,
    decimal BalanceAfter,
    long LedgerSequence,
    PaymentMethod PaymentMethod,
    string? ReferenceNumber,
    string? Notes,
    string CreatedBy,
    DateTime CreatedAt
);

public record KhataSettlementReceiptDto(
    string ReceiptNumber,
    Guid TransactionId,
    Guid CustomerId,
    string CustomerName,
    string CustomerPhone,
    string? CustomerRfidTag,
    decimal PreviousBalance,
    decimal AmountPaid,
    decimal RemainingBalance,
    bool IsFullySettled,
    PaymentMethod PaymentMethod,
    string? ReferenceNumber,
    string? Notes,
    string RecordedBy,
    DateTime SettledAt,
    KhataTransactionDto Transaction
);

public record KhataOverviewResponseDto(
    decimal TotalMarketReceivable,
    decimal TotalAdvanceCredits,
    int ActiveDebtorsCount,
    int OverLimitCount,
    int SettledCount,
    int TotalCustomersCount,
    PagedResult<CustomerLedgerSummaryDto> Customers
);
