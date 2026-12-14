using HisabFlow.Domain.Enums;

namespace HisabFlow.Domain.Entities;

/// <summary>
/// Immutable append-only Digital Khata ledger row tracking every credit sale,
/// payment settlement, or balance adjustment for a customer.
/// </summary>
public class KhataTransaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CustomerId { get; set; }
    public KhataEntryType EntryType { get; set; }
    public decimal Amount { get; set; }
    public decimal SignedDelta { get; set; }
    public decimal BalanceBefore { get; set; }
    public decimal BalanceAfter { get; set; }
    public long LedgerSequence { get; set; }
    public PaymentMethod PaymentMethod { get; set; } = PaymentMethod.Cash;
    public string? ReferenceNumber { get; set; }
    public string? Notes { get; set; }
    public string CreatedBy { get; set; } = "system";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Customer? Customer { get; set; }
}
