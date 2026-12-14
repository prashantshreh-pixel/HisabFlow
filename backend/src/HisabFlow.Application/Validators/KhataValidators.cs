using FluentValidation;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;

namespace HisabFlow.Application.Validators;

public class CreateKhataEntryRequestValidator : AbstractValidator<CreateKhataEntryRequest>
{
    public CreateKhataEntryRequestValidator()
    {
        RuleFor(x => x.CustomerId)
            .NotEmpty().WithMessage("Customer ID is required.");

        RuleFor(x => x.EntryType)
            .IsInEnum().WithMessage("Invalid Khata entry type.");

        RuleFor(x => x.Amount)
            .GreaterThan(0m)
            .When(x => x.EntryType is KhataEntryType.CreditSale or KhataEntryType.PaymentReceived)
            .WithMessage("Amount must be greater than zero for credit sales and payments.");

        RuleFor(x => x.Amount)
            .NotEqual(0m)
            .When(x => x.EntryType == KhataEntryType.Adjustment)
            .WithMessage("Adjustment amount must be non-zero.");

        RuleFor(x => x.PaymentMethod)
            .IsInEnum().WithMessage("Invalid payment method.");

        RuleFor(x => x.ReferenceNumber)
            .MaximumLength(50).WithMessage("Reference number cannot exceed 50 characters.")
            .When(x => !string.IsNullOrEmpty(x.ReferenceNumber));

        RuleFor(x => x.Notes)
            .MaximumLength(500).WithMessage("Notes cannot exceed 500 characters.")
            .When(x => !string.IsNullOrEmpty(x.Notes));
    }
}

public class SettleKhataPaymentRequestValidator : AbstractValidator<SettleKhataPaymentRequest>
{
    public SettleKhataPaymentRequestValidator()
    {
        RuleFor(x => x.CustomerId)
            .NotEmpty().WithMessage("Customer ID is required.");

        RuleFor(x => x.Amount)
            .GreaterThan(0m).WithMessage("Settlement amount must be greater than zero.");

        RuleFor(x => x.PaymentMethod)
            .IsInEnum().WithMessage("Invalid payment method.");

        RuleFor(x => x.ReferenceNumber)
            .MaximumLength(50).WithMessage("Reference number cannot exceed 50 characters.")
            .When(x => !string.IsNullOrEmpty(x.ReferenceNumber));

        RuleFor(x => x.Notes)
            .MaximumLength(500).WithMessage("Notes cannot exceed 500 characters.")
            .When(x => !string.IsNullOrEmpty(x.Notes));
    }
}
