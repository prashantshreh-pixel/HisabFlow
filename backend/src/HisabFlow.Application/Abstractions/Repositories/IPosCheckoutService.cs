using HisabFlow.Application.DTOs;

namespace HisabFlow.Application.Abstractions.Repositories;

public interface IPosCheckoutService
{
    Task<PosProductLookupDto?> GetProductByBarcodeAsync(
        string barcode,
        CancellationToken cancellationToken = default);

    Task<PosProductLookupDto> QuickCreateProductAsync(
        QuickCreatePosProductRequest request,
        CancellationToken cancellationToken = default);

    Task<PosInvoiceDto> CheckoutAsync(
        PosCheckoutRequest request,
        CancellationToken cancellationToken = default);

    Task<PosInvoiceDto?> GetInvoiceByIdAsync(
        Guid invoiceId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PosInvoiceDto>> GetRecentInvoicesAsync(
        int count = 25,
        CancellationToken cancellationToken = default);
}
