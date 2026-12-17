using FluentAssertions;
using HisabFlow.Api.Controllers;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;

namespace HisabFlow.Tests.Controllers;

public class PosControllerTests
{
    private readonly Mock<IPosCheckoutService> _mockService;
    private readonly PosController _controller;

    public PosControllerTests()
    {
        _mockService = new Mock<IPosCheckoutService>();
        _controller = new PosController(_mockService.Object);
    }

    [Fact]
    public async Task GetProductByBarcode_ShouldReturn404NotFound_WhenBarcodeIsUnknown()
    {
        _mockService.Setup(s => s.GetProductByBarcodeAsync("890999000", It.IsAny<CancellationToken>()))
            .ReturnsAsync((PosProductLookupDto?)null);

        var result = await _controller.GetProductByBarcode("890999000", CancellationToken.None);

        result.Result.Should().BeOfType<NotFoundObjectResult>();
    }

    [Fact]
    public async Task GetProductByBarcode_ShouldReturn200Ok_WhenBarcodeExists()
    {
        var dto = new PosProductLookupDto(Guid.NewGuid(), "Lays Classic", "8901491101837", "Snacks", "pkt", 50m, 30m, 5m, "Lays", null);
        _mockService.Setup(s => s.GetProductByBarcodeAsync("8901491101837", It.IsAny<CancellationToken>()))
            .ReturnsAsync(dto);

        var result = await _controller.GetProductByBarcode("8901491101837", CancellationToken.None);

        var ok = result.Result.Should().BeOfType<OkObjectResult>().Subject;
        ok.Value.Should().Be(dto);
    }

    [Fact]
    public async Task Checkout_ShouldReturn201CreatedWithPosInvoiceDto()
    {
        var req = new PosCheckoutRequest(
            PosPaymentMethod.QR,
            null,
            [new PosCheckoutItemRequest(Guid.NewGuid(), 2m, 50m, 0m)]);

        var expected = new PosInvoiceDto(
            Guid.NewGuid(), "INV-261214-AA11BB", PosPaymentMethod.QR, null, null, null,
            100m, 0m, 0m, 0m, 0m, 100m, 100m, 0m, null, null, null, null, "cashier", DateTime.UtcNow, []);

        _mockService.Setup(s => s.CheckoutAsync(req, It.IsAny<CancellationToken>()))
            .ReturnsAsync(expected);

        var result = await _controller.Checkout(req, CancellationToken.None);

        var created = result.Result.Should().BeOfType<ObjectResult>().Subject;
        created.StatusCode.Should().Be(StatusCodes.Status201Created);
        created.Value.Should().Be(expected);
    }
}
