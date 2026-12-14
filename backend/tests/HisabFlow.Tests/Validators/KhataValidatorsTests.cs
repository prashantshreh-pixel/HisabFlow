using FluentAssertions;
using HisabFlow.Application.DTOs;
using HisabFlow.Application.Validators;
using HisabFlow.Domain.Enums;

namespace HisabFlow.Tests.Validators;

public class KhataValidatorsTests
{
    private readonly CreateKhataEntryRequestValidator _entryValidator = new();
    private readonly SettleKhataPaymentRequestValidator _settleValidator = new();

    [Theory]
    [InlineData(KhataEntryType.CreditSale, 0, false)]
    [InlineData(KhataEntryType.CreditSale, -10, false)]
    [InlineData(KhataEntryType.CreditSale, 250.5, true)]
    [InlineData(KhataEntryType.PaymentReceived, 0, false)]
    [InlineData(KhataEntryType.PaymentReceived, -50, false)]
    [InlineData(KhataEntryType.PaymentReceived, 100, true)]
    [InlineData(KhataEntryType.Adjustment, 0, false)]
    [InlineData(KhataEntryType.Adjustment, -75.25, true)]
    [InlineData(KhataEntryType.Adjustment, 75.25, true)]
    public void CreateKhataEntryRequestValidator_ShouldValidateAmountByEntryType(
        KhataEntryType entryType,
        decimal amount,
        bool expectedValid)
    {
        var req = new CreateKhataEntryRequest(Guid.NewGuid(), entryType, amount, PaymentMethod.Cash, "REF-1", "Note");
        var result = _entryValidator.Validate(req);
        result.IsValid.Should().Be(expectedValid);
    }

    [Fact]
    public void CreateKhataEntryRequestValidator_ShouldRejectEmptyCustomerId()
    {
        var req = new CreateKhataEntryRequest(Guid.Empty, KhataEntryType.CreditSale, 100m);
        var result = _entryValidator.Validate(req);
        result.IsValid.Should().BeFalse();
        result.Errors.Should().Contain(e => e.PropertyName == "CustomerId");
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(-1, false)]
    [InlineData(0.01, true)]
    [InlineData(5000, true)]
    public void SettleKhataPaymentRequestValidator_ShouldRequirePositiveAmount(decimal amount, bool expectedValid)
    {
        var req = new SettleKhataPaymentRequest(Guid.NewGuid(), amount, PaymentMethod.QrPayment, "FP-1", "Settled");
        var result = _settleValidator.Validate(req);
        result.IsValid.Should().Be(expectedValid);
    }
}
