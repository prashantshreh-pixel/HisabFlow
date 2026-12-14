namespace HisabFlow.Domain.Enums;

/// <summary>
/// Categorizes immutable Digital Khata customer ledger entries.
/// </summary>
public enum KhataEntryType
{
    CreditSale = 1,
    PaymentReceived = 2,
    Adjustment = 3
}
