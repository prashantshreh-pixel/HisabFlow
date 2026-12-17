using HisabFlow.Domain.Enums;

namespace HisabFlow.Application.DTOs;

public record PosCheckoutItemRequest(
    Guid ProductId,
    decimal Quantity,
    decimal UnitPrice,
    decimal Discount = 0m
);

public record PosCheckoutRequest(
    PosPaymentMethod PaymentMethod,
    Guid? CustomerId,
    IReadOnlyList<PosCheckoutItemRequest> Items,
    decimal OrderDiscount = 0m,
    decimal TaxAmount = 0m,
    decimal? AmountTendered = null,
    string? Notes = null
);

public record PosInvoiceItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    string? Barcode,
    string Unit,
    decimal Quantity,
    decimal UnitPrice,
    decimal Discount,
    decimal LineTotal,
    decimal StockRemaining
);

public record PosInvoiceDto(
    Guid Id,
    string InvoiceNumber,
    PosPaymentMethod PaymentMethod,
    Guid? CustomerId,
    string? CustomerName,
    string? CustomerPhone,
    decimal GrossSubtotal,
    decimal ItemDiscountTotal,
    decimal OrderDiscount,
    decimal TotalDiscount,
    decimal TaxAmount,
    decimal GrandTotal,
    decimal AmountTendered,
    decimal ChangeDue,
    decimal? CustomerPreviousBalance,
    decimal? CustomerBalanceAfter,
    Guid? KhataTransactionId,
    string? Notes,
    string CashierName,
    DateTime CreatedAt,
    IReadOnlyList<PosInvoiceItemDto> Items
);

public record PosProductLookupDto(
    Guid Id,
    string Name,
    string Barcode,
    string Category,
    string Unit,
    decimal SellingPrice,
    decimal StockQuantity,
    decimal MinStockAlert,
    string? Brand,
    string? ImageUrl
);

public record QuickCreatePosProductRequest(
    string Name,
    string Barcode,
    decimal SellingPrice,
    decimal CostPrice = 0m,
    decimal StockQuantity = 1m,
    string Category = "General",
    string Unit = "pcs",
    decimal MinStockAlert = 5m,
    string? Brand = null
);
