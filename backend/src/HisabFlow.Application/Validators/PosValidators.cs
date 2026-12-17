using FluentValidation;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;

namespace HisabFlow.Application.Validators;

public class PosCheckoutItemRequestValidator : AbstractValidator<PosCheckoutItemRequest>
{
    public PosCheckoutItemRequestValidator()
    {
        RuleFor(x => x.ProductId)
            .NotEmpty().WithMessage("Product ID is required.");

        RuleFor(x => x.Quantity)
            .GreaterThan(0m).WithMessage("Item quantity must be greater than zero.");

        RuleFor(x => x.UnitPrice)
            .GreaterThanOrEqualTo(0m).WithMessage("Unit price cannot be negative.");

        RuleFor(x => x.Discount)
            .GreaterThanOrEqualTo(0m).WithMessage("Item discount cannot be negative.")
            .Must((item, discount) => discount <= item.Quantity * item.UnitPrice)
            .WithMessage("Item discount cannot exceed line gross amount.");
    }
}

public class PosCheckoutRequestValidator : AbstractValidator<PosCheckoutRequest>
{
    public PosCheckoutRequestValidator()
    {
        RuleFor(x => x.PaymentMethod)
            .IsInEnum().WithMessage("Invalid POS payment method. Supported: Cash, QR, Khata.");

        RuleFor(x => x.Items)
            .NotEmpty().WithMessage("Checkout cart must contain at least one item.");

        RuleForEach(x => x.Items)
            .SetValidator(new PosCheckoutItemRequestValidator());

        RuleFor(x => x.CustomerId)
            .NotNull().WithMessage("Customer selection is required for Khata credit checkout.")
            .NotEqual(Guid.Empty).WithMessage("Customer selection is required for Khata credit checkout.")
            .When(x => x.PaymentMethod == PosPaymentMethod.Khata);

        RuleFor(x => x.OrderDiscount)
            .GreaterThanOrEqualTo(0m).WithMessage("Order discount cannot be negative.");

        RuleFor(x => x.TaxAmount)
            .GreaterThanOrEqualTo(0m).WithMessage("Tax amount cannot be negative.");

        RuleFor(x => x.AmountTendered)
            .GreaterThanOrEqualTo(0m).WithMessage("Amount tendered cannot be negative.")
            .When(x => x.AmountTendered.HasValue);

        RuleFor(x => x.Notes)
            .MaximumLength(500).WithMessage("Checkout notes cannot exceed 500 characters.")
            .When(x => !string.IsNullOrEmpty(x.Notes));
    }
}

public class QuickCreatePosProductRequestValidator : AbstractValidator<QuickCreatePosProductRequest>
{
    public QuickCreatePosProductRequestValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Product name is required.")
            .MaximumLength(200).WithMessage("Product name cannot exceed 200 characters.");

        RuleFor(x => x.Barcode)
            .NotEmpty().WithMessage("Barcode is required.")
            .MaximumLength(50).WithMessage("Barcode cannot exceed 50 characters.");

        RuleFor(x => x.SellingPrice)
            .GreaterThan(0m).WithMessage("Selling price must be greater than zero.");

        RuleFor(x => x.CostPrice)
            .GreaterThanOrEqualTo(0m).WithMessage("Cost price cannot be negative.");

        RuleFor(x => x.StockQuantity)
            .GreaterThanOrEqualTo(0m).WithMessage("Initial stock quantity cannot be negative.");

        RuleFor(x => x.Category)
            .NotEmpty().WithMessage("Category is required.")
            .MaximumLength(100).WithMessage("Category cannot exceed 100 characters.");

        RuleFor(x => x.Unit)
            .NotEmpty().WithMessage("Unit is required.")
            .MaximumLength(20).WithMessage("Unit cannot exceed 20 characters.");
    }
}
