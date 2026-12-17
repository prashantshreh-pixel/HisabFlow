using System.Data;
using System.Data.Common;
using System.Text.Json;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.Common.Interfaces;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Entities;
using HisabFlow.Domain.Enums;
using HisabFlow.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HisabFlow.Infrastructure.Services;

public class PosCheckoutService : IPosCheckoutService
{
    private const int MaxConcurrencyRetries = 25;

    private readonly HisabFlowDbContext _dbContext;
    private readonly IAuditRepository? _auditRepo;
    private readonly IReportRepository? _reportRepo;
    private readonly ICurrentUserService _currentUser;

    public PosCheckoutService(
        HisabFlowDbContext dbContext,
        IAuditRepository? auditRepo = null,
        IReportRepository? reportRepo = null,
        ICurrentUserService? currentUser = null)
    {
        _dbContext = dbContext;
        _auditRepo = auditRepo;
        _reportRepo = reportRepo;
        _currentUser = currentUser ?? new CurrentUserService(new Microsoft.AspNetCore.Http.HttpContextAccessor());
    }

    public async Task<PosProductLookupDto?> GetProductByBarcodeAsync(
        string barcode,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(barcode))
            return null;

        var cleanBarcode = barcode.Trim();

        // Pure indexed projection query (zero tracking overhead, zero external HTTP hop -> sub-5ms scan response)
        return await _dbContext.Products
            .AsNoTracking()
            .Where(p => p.Barcode == cleanBarcode && p.IsActive)
            .Select(p => new PosProductLookupDto(
                p.Id,
                p.Name,
                p.Barcode ?? cleanBarcode,
                p.Category,
                p.Unit,
                p.SellingPrice,
                p.StockQuantity,
                p.MinStockAlert,
                p.Brand,
                p.ImageUrl
            ))
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<PosProductLookupDto> QuickCreateProductAsync(
        QuickCreatePosProductRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            throw new ArgumentException("Product name is required.", nameof(request));

        if (string.IsNullOrWhiteSpace(request.Barcode))
            throw new ArgumentException("Barcode is required.", nameof(request));

        if (request.SellingPrice <= 0m)
            throw new ArgumentException("Selling price must be greater than zero.", nameof(request));

        if (request.CostPrice < 0m || request.StockQuantity < 0m)
            throw new ArgumentException("Cost price and stock quantity cannot be negative.", nameof(request));

        var cleanBarcode = request.Barcode.Trim();
        var cleanName = request.Name.Trim();
        var cleanCategory = string.IsNullOrWhiteSpace(request.Category) ? "General" : request.Category.Trim();
        var cleanUnit = string.IsNullOrWhiteSpace(request.Unit) ? "pcs" : request.Unit.Trim();
        var cleanBrand = string.IsNullOrWhiteSpace(request.Brand) ? null : request.Brand.Trim();

        var existing = await _dbContext.Products
            .AsNoTracking()
            .AnyAsync(p => p.Barcode == cleanBarcode && p.IsActive, cancellationToken);

        if (existing)
        {
            throw new InvalidOperationException($"Barcode '{cleanBarcode}' is already assigned to an active product.");
        }

        var now = DateTime.UtcNow;
        var product = new Product
        {
            Id = Guid.NewGuid(),
            Name = cleanName,
            Barcode = cleanBarcode,
            Category = cleanCategory,
            Unit = cleanUnit,
            SellingPrice = request.SellingPrice,
            CostPrice = request.CostPrice,
            StockQuantity = request.StockQuantity,
            MinStockAlert = Math.Max(0m, request.MinStockAlert),
            Brand = cleanBrand,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        var strategy = _dbContext.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _dbContext.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                _dbContext.Products.Add(product);

                if (product.StockQuantity > 0m)
                {
                    _dbContext.StockMovements.Add(new StockMovement
                    {
                        Id = Guid.NewGuid(),
                        ProductId = product.Id,
                        MovementType = "INITIAL_STOCK",
                        QuantityChange = product.StockQuantity,
                        StockAfter = product.StockQuantity,
                        ReferenceId = cleanBarcode,
                        Notes = $"Quick-added at POS terminal ({cleanBarcode})",
                        CreatedAt = now
                    });
                }

                await _dbContext.SaveChangesAsync(cancellationToken);
                await tx.CommitAsync(cancellationToken);
            }
            catch
            {
                await SafeRollbackAsync(tx, cancellationToken);
                throw;
            }
        });

        await TryLogAuditAsync(
            "Product",
            product.Id.ToString(),
            "POS_QUICK_CREATE",
            new { product.Name, product.Barcode, product.SellingPrice, product.StockQuantity },
            cancellationToken);

        _reportRepo?.InvalidateCache();

        return new PosProductLookupDto(
            product.Id,
            product.Name,
            cleanBarcode,
            product.Category,
            product.Unit,
            product.SellingPrice,
            product.StockQuantity,
            product.MinStockAlert,
            product.Brand,
            product.ImageUrl
        );
    }

    public async Task<PosInvoiceDto> CheckoutAsync(
        PosCheckoutRequest request,
        CancellationToken cancellationToken = default)
    {
        ValidateCheckoutRequest(request);

        var actor = string.IsNullOrWhiteSpace(_currentUser.Username) ? "cashier" : _currentUser.Username;
        var cleanNotes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();
        var isSqlServer = _dbContext.Database.IsSqlServer();
        var distinctProductIds = request.Items
            .Select(i => i.ProductId)
            .Distinct()
            .OrderBy(id => id)
            .ToList();

        for (var attempt = 1; attempt <= MaxConcurrencyRetries; attempt++)
        {
            _dbContext.ChangeTracker.Clear();
            var strategy = _dbContext.Database.CreateExecutionStrategy();

            try
            {
                var invoice = await strategy.ExecuteAsync(async () =>
                {
                    await using var tx = isSqlServer
                        ? await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken)
                        : await _dbContext.Database.BeginTransactionAsync(cancellationToken);

                    try
                    {
                        var now = DateTime.UtcNow;
                        var invoiceNumber = GenerateInvoiceNumber(now);
                        var saleId = Guid.NewGuid();

                        // 1. Lock & load distinct products in deterministic ProductId order
                        var lockedProducts = await LoadAndLockProductsAsync(distinctProductIds, isSqlServer, cancellationToken);
                        var productsById = lockedProducts.ToDictionary(p => p.Id);

                        foreach (var productId in distinctProductIds)
                        {
                            if (!productsById.TryGetValue(productId, out var prod) || !prod.IsActive)
                            {
                                throw new KeyNotFoundException($"Product with ID '{productId}' does not exist or is inactive.");
                            }
                        }

                        // 2. Validate aggregate requested stock per product before mutating
                        foreach (var group in request.Items.GroupBy(i => i.ProductId))
                        {
                            var prod = productsById[group.Key];
                            var totalRequested = group.Sum(i => i.Quantity);
                            if (prod.StockQuantity < totalRequested)
                            {
                                throw new InvalidOperationException(
                                    $"Insufficient stock for '{prod.Name}'. Available: {prod.StockQuantity} {prod.Unit}, Requested: {totalRequested} {prod.Unit}.");
                            }
                        }

                        // 3. Calculate line totals, deduct Product.StockQuantity, and append StockMovement audit logs
                        decimal grossSubtotal = 0m;
                        decimal itemDiscountTotal = 0m;
                        var saleItems = new List<SaleItem>(request.Items.Count);
                        var lineDrafts = new List<(SaleItem Entity, string? Barcode, Guid ProductId)>(request.Items.Count);

                        foreach (var reqItem in request.Items)
                        {
                            var prod = productsById[reqItem.ProductId];
                            var unitPrice = reqItem.UnitPrice;
                            var lineGross = unitPrice * reqItem.Quantity;

                            if (reqItem.Discount < 0m || reqItem.Discount > lineGross)
                            {
                                throw new InvalidOperationException(
                                    $"Invalid line discount (Rs. {reqItem.Discount}) for '{prod.Name}'. Cannot exceed line gross Rs. {lineGross}.");
                            }

                            var lineNet = lineGross - reqItem.Discount;
                            grossSubtotal += lineGross;
                            itemDiscountTotal += reqItem.Discount;

                            var updatedStock = prod.StockQuantity - reqItem.Quantity;
                            prod.StockQuantity = updatedStock;
                            prod.UpdatedAt = now;

                            var saleItem = new SaleItem
                            {
                                Id = Guid.NewGuid(),
                                SaleId = saleId,
                                ProductId = prod.Id,
                                ProductName = prod.Name,
                                Unit = prod.Unit,
                                UnitPrice = unitPrice,
                                CostPrice = prod.CostPrice,
                                Quantity = reqItem.Quantity,
                                DiscountAmount = reqItem.Discount,
                                Subtotal = lineNet,
                                CreatedAt = now
                            };

                            saleItems.Add(saleItem);
                            lineDrafts.Add((saleItem, prod.Barcode, prod.Id));

                            _dbContext.StockMovements.Add(new StockMovement
                            {
                                Id = Guid.NewGuid(),
                                ProductId = prod.Id,
                                MovementType = "SALE",
                                QuantityChange = -reqItem.Quantity,
                                StockAfter = updatedStock,
                                ReferenceId = invoiceNumber,
                                Notes = $"POS Checkout {invoiceNumber} ({reqItem.Quantity} {prod.Unit})",
                                CreatedAt = now
                            });
                        }

                        var netAfterItemDiscount = grossSubtotal - itemDiscountTotal;
                        if (request.OrderDiscount > netAfterItemDiscount)
                        {
                            throw new InvalidOperationException(
                                $"Order discount (Rs. {request.OrderDiscount}) cannot exceed discounted subtotal (Rs. {netAfterItemDiscount}).");
                        }

                        var totalDiscount = itemDiscountTotal + request.OrderDiscount;
                        var taxAmount = request.TaxAmount;
                        var grandTotal = Math.Max(0m, grossSubtotal - totalDiscount + taxAmount);

                        // 4. Resolve payment breakdown & optional Customer / Khata ledger posting
                        decimal cashPaid = 0m;
                        decimal digitalPaid = 0m;
                        decimal creditPaid = 0m;
                        decimal amountTendered;
                        decimal changeDue = 0m;

                        switch (request.PaymentMethod)
                        {
                            case PosPaymentMethod.Cash:
                                amountTendered = request.AmountTendered ?? grandTotal;
                                if (amountTendered < grandTotal)
                                {
                                    throw new InvalidOperationException(
                                        $"Cash tendered (Rs. {amountTendered}) is less than grand total (Rs. {grandTotal}).");
                                }
                                changeDue = amountTendered - grandTotal;
                                cashPaid = grandTotal;
                                break;

                            case PosPaymentMethod.QR:
                                amountTendered = grandTotal;
                                digitalPaid = grandTotal;
                                break;

                            case PosPaymentMethod.Khata:
                                amountTendered = 0m;
                                creditPaid = grandTotal;
                                break;

                            default:
                                throw new ArgumentOutOfRangeException(nameof(request), "Unsupported POS payment method.");
                        }

                        Customer? customer = null;
                        decimal? customerPreviousBalance = null;
                        decimal? customerBalanceAfter = null;
                        Guid? khataTxId = null;

                        if (request.CustomerId.HasValue && request.CustomerId.Value != Guid.Empty)
                        {
                            var custId = request.CustomerId.Value;
                            customer = isSqlServer
                                ? await _dbContext.Customers
                                    .FromSqlInterpolated(
                                        $"SELECT id, name, phone, address, rfid_tag, credit_limit, current_balance, ledger_version, is_active, created_at, updated_at FROM customers WITH (UPDLOCK, ROWLOCK) WHERE id = {custId} AND is_active = 1")
                                    .SingleOrDefaultAsync(cancellationToken)
                                : await _dbContext.Customers
                                    .SingleOrDefaultAsync(c => c.Id == custId && c.IsActive, cancellationToken);

                            if (customer == null)
                            {
                                throw new KeyNotFoundException($"Selected customer '{custId}' was not found or is inactive.");
                            }

                            customerPreviousBalance = customer.CurrentBalance;
                            customerBalanceAfter = customer.CurrentBalance;
                        }

                        if (request.PaymentMethod == PosPaymentMethod.Khata)
                        {
                            if (customer == null)
                            {
                                throw new InvalidOperationException("A valid active customer is required for Khata credit checkout.");
                            }

                            if (customer.CreditLimit > 0m && (customer.CurrentBalance + grandTotal) > customer.CreditLimit)
                            {
                                throw new InvalidOperationException(
                                    $"Credit limit exceeded for '{customer.Name}'. Current Due: Rs. {customer.CurrentBalance}, Bill Total: Rs. {grandTotal}, Credit Limit: Rs. {customer.CreditLimit}.");
                            }

                            var balanceBefore = customer.CurrentBalance;
                            var balanceAfter = balanceBefore + grandTotal;
                            var nextSequence = customer.LedgerVersion + 1;

                            customer.CurrentBalance = balanceAfter;
                            customer.LedgerVersion = nextSequence;
                            customer.UpdatedAt = now;

                            customerPreviousBalance = balanceBefore;
                            customerBalanceAfter = balanceAfter;

                            var khataNotes = string.IsNullOrWhiteSpace(cleanNotes)
                                ? $"POS Credit Sale - Bill #{invoiceNumber}"
                                : $"POS Credit Sale - Bill #{invoiceNumber} ({cleanNotes})";

                            var khataTx = new KhataTransaction
                            {
                                Id = Guid.NewGuid(),
                                CustomerId = customer.Id,
                                EntryType = KhataEntryType.CreditSale,
                                Amount = grandTotal,
                                SignedDelta = grandTotal,
                                BalanceBefore = balanceBefore,
                                BalanceAfter = balanceAfter,
                                LedgerSequence = nextSequence,
                                PaymentMethod = PaymentMethod.CreditNote,
                                ReferenceNumber = invoiceNumber,
                                Notes = khataNotes,
                                CreatedBy = actor,
                                CreatedAt = now
                            };

                            khataTxId = khataTx.Id;
                            _dbContext.KhataTransactions.Add(khataTx);

                            if (grandTotal > 0m)
                            {
                                _dbContext.CustomerLedgerEntries.Add(new CustomerLedgerEntry
                                {
                                    Id = khataTx.Id,
                                    CustomerId = customer.Id,
                                    Type = TransactionType.Debit,
                                    Amount = grandTotal,
                                    BalanceAfter = balanceAfter,
                                    PaymentMethod = PaymentMethod.CreditNote,
                                    Particulars = khataNotes,
                                    BillNumber = invoiceNumber,
                                    TransactionDate = now,
                                    CreatedAt = now
                                });
                            }
                        }

                        // 5. Persist SaleInvoice (sales + sale_items)
                        var sale = new Sale
                        {
                            Id = saleId,
                            InvoiceNumber = invoiceNumber,
                            CustomerId = customer?.Id,
                            CustomerName = customer?.Name,
                            CustomerPhone = customer?.Phone,
                            Subtotal = grossSubtotal,
                            DiscountAmount = totalDiscount,
                            TaxAmount = taxAmount,
                            TotalAmount = grandTotal,
                            PaidAmount = amountTendered,
                            ChangeAmount = changeDue,
                            PaymentMethod = (int)request.PaymentMethod,
                            CashPaid = cashPaid,
                            DigitalPaid = digitalPaid,
                            CreditPaid = creditPaid,
                            Notes = cleanNotes,
                            IsRefunded = false,
                            RefundedAt = null,
                            SaleDate = now,
                            CreatedAt = now,
                            UpdatedAt = now,
                            Items = saleItems
                        };

                        _dbContext.Sales.Add(sale);
                        await _dbContext.SaveChangesAsync(cancellationToken);
                        await tx.CommitAsync(cancellationToken);

                        var itemDtos = lineDrafts
                            .Select(d => new PosInvoiceItemDto(
                                d.Entity.Id,
                                d.Entity.ProductId,
                                d.Entity.ProductName,
                                d.Barcode,
                                d.Entity.Unit,
                                d.Entity.Quantity,
                                d.Entity.UnitPrice,
                                d.Entity.DiscountAmount,
                                d.Entity.Subtotal,
                                productsById[d.ProductId].StockQuantity
                            ))
                            .ToList();

                        return new PosInvoiceDto(
                            sale.Id,
                            sale.InvoiceNumber,
                            request.PaymentMethod,
                            sale.CustomerId,
                            sale.CustomerName,
                            sale.CustomerPhone,
                            grossSubtotal,
                            itemDiscountTotal,
                            request.OrderDiscount,
                            totalDiscount,
                            taxAmount,
                            grandTotal,
                            amountTendered,
                            changeDue,
                            customerPreviousBalance,
                            customerBalanceAfter,
                            khataTxId,
                            cleanNotes,
                            actor,
                            now,
                            itemDtos
                        );
                    }
                    catch
                    {
                        await SafeRollbackAsync(tx, cancellationToken);
                        throw;
                    }
                });

                await TryLogAuditAsync(
                    "Sale",
                    invoice.Id.ToString(),
                    "POS_CHECKOUT",
                    new
                    {
                        invoice.InvoiceNumber,
                        PaymentMethod = invoice.PaymentMethod.ToString(),
                        invoice.GrandTotal,
                        invoice.CustomerId,
                        ItemCount = invoice.Items.Count
                    },
                    cancellationToken);

                _reportRepo?.InvalidateCache();
                return invoice;
            }
            catch (Exception ex) when (attempt < MaxConcurrencyRetries && IsRetryableConcurrencyException(ex))
            {
                _dbContext.ChangeTracker.Clear();
                var delayMs = Math.Min(120, (attempt * 4) + Random.Shared.Next(2, 12));
                await Task.Delay(delayMs, cancellationToken);
            }
        }

        throw new InvalidOperationException("Unable to complete POS checkout due to concurrent stock contention. Please try again.");
    }

    public async Task<PosInvoiceDto?> GetInvoiceByIdAsync(
        Guid invoiceId,
        CancellationToken cancellationToken = default)
    {
        var sale = await _dbContext.Sales
            .AsNoTracking()
            .Include(s => s.Items)
            .SingleOrDefaultAsync(s => s.Id == invoiceId, cancellationToken);

        if (sale == null) return null;

        var productIds = sale.Items.Select(i => i.ProductId).Distinct().ToList();
        var productsMap = await _dbContext.Products
            .AsNoTracking()
            .Where(p => productIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => (p.Barcode, p.StockQuantity), cancellationToken);

        return MapSaleToPosInvoiceDto(sale, productsMap);
    }

    public async Task<IReadOnlyList<PosInvoiceDto>> GetRecentInvoicesAsync(
        int count = 25,
        CancellationToken cancellationToken = default)
    {
        var capped = Math.Clamp(count, 1, 100);
        var sales = await _dbContext.Sales
            .AsNoTracking()
            .Include(s => s.Items)
            .OrderByDescending(s => s.SaleDate)
            .ThenByDescending(s => s.CreatedAt)
            .Take(capped)
            .ToListAsync(cancellationToken);

        if (sales.Count == 0)
            return [];

        var productIds = sales.SelectMany(s => s.Items).Select(i => i.ProductId).Distinct().ToList();
        var productsMap = await _dbContext.Products
            .AsNoTracking()
            .Where(p => productIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => (p.Barcode, p.StockQuantity), cancellationToken);

        return sales.Select(s => MapSaleToPosInvoiceDto(s, productsMap)).ToList();
    }

    private static PosInvoiceDto MapSaleToPosInvoiceDto(
        Sale sale,
        IReadOnlyDictionary<Guid, (string? Barcode, decimal StockQuantity)> productsMap)
    {
        var method = Enum.IsDefined(typeof(PosPaymentMethod), sale.PaymentMethod)
            ? (PosPaymentMethod)sale.PaymentMethod
            : PosPaymentMethod.Cash;

        var itemDiscountTotal = sale.Items.Sum(i => i.DiscountAmount);
        var orderDiscount = Math.Max(0m, sale.DiscountAmount - itemDiscountTotal);

        var items = sale.Items
            .Select(i =>
            {
                var hasProd = productsMap.TryGetValue(i.ProductId, out var meta);
                return new PosInvoiceItemDto(
                    i.Id,
                    i.ProductId,
                    i.ProductName,
                    hasProd ? meta.Barcode : null,
                    i.Unit,
                    i.Quantity,
                    i.UnitPrice,
                    i.DiscountAmount,
                    i.Subtotal,
                    hasProd ? meta.StockQuantity : 0m
                );
            })
            .ToList();

        return new PosInvoiceDto(
            sale.Id,
            sale.InvoiceNumber,
            method,
            sale.CustomerId,
            sale.CustomerName,
            sale.CustomerPhone,
            sale.Subtotal,
            itemDiscountTotal,
            orderDiscount,
            sale.DiscountAmount,
            sale.TaxAmount,
            sale.TotalAmount,
            sale.PaidAmount,
            sale.ChangeAmount,
            null,
            null,
            null,
            sale.Notes,
            "POS",
            sale.SaleDate,
            items
        );
    }

    private async Task<List<Product>> LoadAndLockProductsAsync(
        IReadOnlyList<Guid> sortedProductIds,
        bool isSqlServer,
        CancellationToken cancellationToken)
    {
        if (!isSqlServer)
        {
            return await _dbContext.Products
                .Where(p => sortedProductIds.Contains(p.Id))
                .OrderBy(p => p.Id)
                .ToListAsync(cancellationToken);
        }

        var placeholders = string.Join(", ", Enumerable.Range(0, sortedProductIds.Count).Select(i => $"{{{i}}}"));
        var sql = $"SELECT id, name, category, unit, cost_price, selling_price, stock_quantity, min_stock_alert, barcode, image_url, brand, description, is_active, created_at, updated_at FROM products WITH (UPDLOCK, ROWLOCK) WHERE id IN ({placeholders}) ORDER BY id";
        var args = sortedProductIds.Cast<object>().ToArray();

        return await _dbContext.Products
            .FromSqlRaw(sql, args)
            .ToListAsync(cancellationToken);
    }

    private static void ValidateCheckoutRequest(PosCheckoutRequest request)
    {
        if (!Enum.IsDefined(request.PaymentMethod))
            throw new ArgumentException("Invalid POS payment method.", nameof(request));

        if (request.Items == null || request.Items.Count == 0)
            throw new ArgumentException("Checkout cart must contain at least one item.", nameof(request));

        if (request.OrderDiscount < 0m)
            throw new ArgumentException("Order discount cannot be negative.", nameof(request));

        if (request.TaxAmount < 0m)
            throw new ArgumentException("Tax amount cannot be negative.", nameof(request));

        foreach (var item in request.Items)
        {
            if (item.ProductId == Guid.Empty)
                throw new ArgumentException("Product ID is required for all cart items.", nameof(request));

            if (item.Quantity <= 0m)
                throw new ArgumentException("Item quantity must be greater than zero.", nameof(request));

            if (item.UnitPrice < 0m)
                throw new ArgumentException("Item unit price cannot be negative.", nameof(request));

            if (item.Discount < 0m || item.Discount > item.Quantity * item.UnitPrice)
                throw new ArgumentException("Item discount must be between 0 and line gross amount.", nameof(request));
        }

        if (request.PaymentMethod == PosPaymentMethod.Khata
            && (!request.CustomerId.HasValue || request.CustomerId.Value == Guid.Empty))
        {
            throw new InvalidOperationException("Customer selection is required for Khata credit checkout.");
        }
    }

    private static string GenerateInvoiceNumber(DateTime utcNow)
    {
        var datePrefix = utcNow.ToString("yyMMdd");
        var randomPart = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        return $"INV-{datePrefix}-{randomPart}";
    }

    private static async Task SafeRollbackAsync(IDbContextTransaction tx, CancellationToken cancellationToken)
    {
        try
        {
            await tx.RollbackAsync(cancellationToken);
        }
        catch
        {
            // Ignore secondary rollback failure if provider already rolled back
        }
    }

    private async Task TryLogAuditAsync(
        string entityName,
        string entityId,
        string action,
        object payload,
        CancellationToken cancellationToken)
    {
        if (_auditRepo == null) return;

        try
        {
            var actor = string.IsNullOrWhiteSpace(_currentUser.Username) ? "cashier" : _currentUser.Username;
            await _auditRepo.LogAsync(new CreateAuditLogRequest(
                entityName,
                entityId,
                action,
                JsonSerializer.Serialize(payload),
                actor
            ), cancellationToken);
        }
        catch
        {
            // Do not fail already-committed POS transaction if audit write fails
        }
    }

    private static bool IsRetryableConcurrencyException(Exception ex)
    {
        if (ex is DbUpdateConcurrencyException)
            return true;

        var current = ex;
        while (current != null)
        {
            if (current is SqlException sqlEx && (sqlEx.Number is 1205 or 1222 or 2601 or 2627))
                return true;

            if (current is DbException dbEx)
            {
                var msg = dbEx.Message;
                if (msg.Contains("database is locked", StringComparison.OrdinalIgnoreCase)
                    || msg.Contains("database table is locked", StringComparison.OrdinalIgnoreCase)
                    || msg.Contains("SQLITE_BUSY", StringComparison.OrdinalIgnoreCase)
                    || msg.Contains("SQLITE_LOCKED", StringComparison.OrdinalIgnoreCase)
                    || msg.Contains("ux_khata_transactions_customer_sequence", StringComparison.OrdinalIgnoreCase)
                    || msg.Contains("ux_sales_invoice_number", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }

            current = current.InnerException;
        }

        return false;
    }
}
