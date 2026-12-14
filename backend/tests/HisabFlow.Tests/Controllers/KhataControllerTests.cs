using FluentAssertions;
using HisabFlow.Api.Controllers;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.Common.Models;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;

namespace HisabFlow.Tests.Controllers;

public class KhataControllerTests
{
    private readonly Mock<IKhataService> _mockService;
    private readonly KhataController _controller;

    public KhataControllerTests()
    {
        _mockService = new Mock<IKhataService>();
        _controller = new KhataController(_mockService.Object);
    }

    [Fact]
    public async Task CreateEntry_ShouldReturn201CreatedWithTransactionDto()
    {
        var customerId = Guid.NewGuid();
        var request = new CreateKhataEntryRequest(customerId, KhataEntryType.CreditSale, 450m, PaymentMethod.CreditNote, "INV-9", "Sugar");
        var expected = new KhataTransactionDto(
            Guid.NewGuid(), customerId, "Hari", "9800000001", "RFID-01",
            KhataEntryType.CreditSale, 450m, 450m, 100m, 550m, 2,
            PaymentMethod.CreditNote, "INV-9", "Sugar", "admin", DateTime.UtcNow);

        _mockService.Setup(s => s.CreateEntryAsync(request, It.IsAny<CancellationToken>()))
            .ReturnsAsync(expected);

        var result = await _controller.CreateEntry(request, CancellationToken.None);

        var objectResult = result.Result.Should().BeOfType<ObjectResult>().Subject;
        objectResult.StatusCode.Should().Be(StatusCodes.Status201Created);
        objectResult.Value.Should().Be(expected);
    }

    [Fact]
    public async Task SettlePayment_ShouldReturn201CreatedWithSettlementReceipt()
    {
        var customerId = Guid.NewGuid();
        var txId = Guid.NewGuid();
        var now = DateTime.UtcNow;
        var request = new SettleKhataPaymentRequest(customerId, 550m, PaymentMethod.Cash, "SLIP-1", "Full settle");
        var txDto = new KhataTransactionDto(
            txId, customerId, "Hari", "9800000001", "RFID-01",
            KhataEntryType.PaymentReceived, 550m, -550m, 550m, 0m, 3,
            PaymentMethod.Cash, "SLIP-1", "Full settle", "admin", now);
        var expected = new KhataSettlementReceiptDto(
            "KHT-20261214-0003-ABCD", txId, customerId, "Hari", "9800000001", "RFID-01",
            550m, 550m, 0m, true, PaymentMethod.Cash, "SLIP-1", "Full settle", "admin", now, txDto);

        _mockService.Setup(s => s.SettlePaymentAsync(request, It.IsAny<CancellationToken>()))
            .ReturnsAsync(expected);

        var result = await _controller.SettlePayment(request, CancellationToken.None);

        var objectResult = result.Result.Should().BeOfType<ObjectResult>().Subject;
        objectResult.StatusCode.Should().Be(StatusCodes.Status201Created);
        objectResult.Value.Should().Be(expected);
    }

    [Fact]
    public async Task GetCustomerSummary_ShouldThrowKeyNotFoundException_WhenNotFound()
    {
        var customerId = Guid.NewGuid();
        _mockService.Setup(s => s.GetCustomerSummaryAsync(customerId, It.IsAny<CancellationToken>()))
            .ReturnsAsync((CustomerLedgerSummaryDto?)null);

        Func<Task> act = () => _controller.GetCustomerSummary(customerId, CancellationToken.None);

        await act.Should().ThrowAsync<KeyNotFoundException>();
    }

    [Fact]
    public async Task GetCustomersOverview_ShouldReturn200Ok()
    {
        var overview = new KhataOverviewResponseDto(
            1200m, 0m, 1, 0, 0, 1,
            new PagedResult<CustomerLedgerSummaryDto>([], 1, 20, 0, 0));

        _mockService.Setup(s => s.GetCustomerOverviewAsync(null, "all", "balance_desc", 1, 20, It.IsAny<CancellationToken>()))
            .ReturnsAsync(overview);

        var result = await _controller.GetCustomersOverview();

        var ok = result.Result.Should().BeOfType<OkObjectResult>().Subject;
        ok.Value.Should().Be(overview);
    }
}
