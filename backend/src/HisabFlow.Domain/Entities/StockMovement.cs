namespace HisabFlow.Domain.Entities;

/// <summary>
/// Immutable inventory stock movement audit log entry.
/// </summary>
public class StockMovement
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProductId { get; set; }
    public string MovementType { get; set; } = "SALE";
    public decimal QuantityChange { get; set; }
    public decimal StockAfter { get; set; }
    public string? ReferenceId { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
