using FluentAssertions;
using HisabFlow.Application.DTOs;
using HisabFlow.Application.Validators;
using HisabFlow.Domain.Enums;

namespace HisabFlow.Tests.Validators;

public class PosValidatorsTests
{
    private readonly PosCheckoutRequestValidator _checkoutValidator = new();
    private readonly QuickCreatePosProductRequestValidator _quickCreateValidator = new();

    [Fact]
    public void PosCheckoutRequestValidator_ShouldRequireCustomer_WhenPaymentMethodIsKhata()
    {
        var missingCustomer = new PosCheckoutRequest(
            PosPaymentMethod.Khata,
            CustomerId: null,
            Items: [new PosCheckoutItemRequest(Guid.NewGuid(), 1m, 100m, 0m)]);

        var withCustomer = new PosCheckoutRequest(
            PosPaymentMethod.Khata,
            CustomerId: Guid.NewGuid(),
            Items: [new PosCheckoutItemRequest(Guid.NewGuid(), 1m, 100m, 0m)]);

        _checkoutValidator.Validate(missingCustomer).IsValid.Should().BeFalse();
        _checkoutValidator.Validate(withCustomer).IsValid.Should().BeTrue();
    }

    [Fact]
    public void PosCheckoutRequestValidator_ShouldRejectItemDiscountExceedingLineGross()
    {
        var invalidDiscount = new PosCheckoutRequest(
            PosPaymentMethod.Cash,
            CustomerId: null,
            Items: [new PosCheckoutItemRequest(Guid.NewGuid(), Quantity: 2m, UnitPrice: 50m, Discount: 120m)]);

        var result = _checkoutValidator.Validate(invalidDiscount);
        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.ErrorMessage.Contains("Item discount cannot exceed line gross amount"));
    }

    [Fact]
    public void QuickCreatePosProductRequestValidator_ShouldValidateRequiredBarcodeAndPositivePrice()
    {
        var invalid = new QuickCreatePosProductRequest("", "", 0m);
        var valid = new QuickCreatePosProductRequest("Instant Tea", "89012345", 120m, 95m, 12m);

        _quickCreateValidator.Validate(invalid).IsValid.Should().BeFalse();
        _quickCreateValidator.Validate(valid).IsValid.Should().BeTrue();
    }
}
