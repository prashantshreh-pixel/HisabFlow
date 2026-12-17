using System.Diagnostics;
using FluentAssertions;
using HisabFlow.Application.Common.Interfaces;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Entities;
using HisabFlow.Domain.Enums;
using HisabFlow.Infrastructure.Persistence;
using HisabFlow.Infrastructure.Services;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace HisabFlow.Tests.Services;

public class PosCheckoutServiceTests : IDisposable
{
    private readonly string _dbFilePath;
    private readonly string _connectionString;
    private readonly ICurrentUserService _currentUser;

    public PosCheckoutServiceTests()
    {
        _dbFilePath = Path.Combine(Path.GetTempPath(), $"hisabflow_pos_test_{Guid.NewGuid():N}.db");
        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = _dbFilePath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Cache = SqliteCacheMode.Shared,
            DefaultTimeout = 10
        }.ToString();

        var mockUser = new Mock<ICurrentUserService>();
        mockUser.SetupGet(u => u.Username).Returns("pos-cashier-1");
        mockUser.SetupGet(u => u.UserId).Returns("usr_cashier_1");
        mockUser.SetupGet(u => u.Role).Returns("CASHIER");
        _currentUser = mockUser.Object;

        using var ctx = CreateDbContext();
        ctx.Database.EnsureCreated();
        ctx.Database.ExecuteSqlRaw("PRAGMA journal_mode=WAL;");
        ctx.Database.ExecuteSqlRaw("PRAGMA busy_timeout=5000;");
    }

    private HisabFlowDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<HisabFlowDbContext>()
            .UseSqlite(_connectionString)
            .Options;
        return new HisabFlowDbContext(options);
    }

    private PosCheckoutService CreatePosService(HisabFlowDbContext ctx)
        => new(ctx, auditRepo: null, reportRepo: null, currentUser: _currentUser);

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        TryDelete(_dbFilePath);
        TryDelete($"{_dbFilePath}-wal");
        TryDelete($"{_dbFilePath}-shm");
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch
        {
            // Ignore temp file lock race on Windows
        }
    }

    [Fact]
    public async Task GetProductByBarcodeAsync_ShouldReturnKnownProductFast_AndNullForUnknownBarcode()
    {
        // Arrange
        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Products.Add(new Product
            {
                Id = Guid.NewGuid(),
                Name = "Wai Wai Chicken 75g",
                Barcode = "8901790101015",
                Category = "Packaged Foods & Snacks",
                Unit = "pkt",
                CostPrice = 20m,
                SellingPrice = 25m,
                StockQuantity = 120m,
                MinStockAlert = 10m,
                IsActive = true
            });
            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var svc = CreatePosService(ctx);

        // Warmup query cache once, then time indexed lookup
        _ = await svc.GetProductByBarcodeAsync("8901790101015");

        var sw = Stopwatch.StartNew();
        var found = await svc.GetProductByBarcodeAsync("8901790101015");
        sw.Stop();

        var unknown = await svc.GetProductByBarcodeAsync("9999999999999");

        // Assert
        found.Should().NotBeNull();
        found!.Name.Should().Be("Wai Wai Chicken 75g");
        found.SellingPrice.Should().Be(25m);
        found.StockQuantity.Should().Be(120m);
        sw.ElapsedMilliseconds.Should().BeLessThan(50);

        unknown.Should().BeNull();
    }

    [Fact]
    public async Task QuickCreateProductAsync_ShouldRegisterUnknownBarcode_AndRecordInitialStockMovement()
    {
        await using var ctx = CreateDbContext();
        var svc = CreatePosService(ctx);

        var created = await svc.QuickCreateProductAsync(new QuickCreatePosProductRequest(
            Name: "DDC Dairy Milk 500ml",
            Barcode: "8904001122334",
            SellingPrice: 55m,
            CostPrice: 48m,
            StockQuantity: 24m,
            Category: "Dairy",
            Unit: "pkt",
            MinStockAlert: 5m,
            Brand: "DDC"
        ));

        created.Barcode.Should().Be("8904001122334");
        created.StockQuantity.Should().Be(24m);

        var lookedUp = await svc.GetProductByBarcodeAsync("8904001122334");
        lookedUp.Should().NotBeNull();
        lookedUp!.Id.Should().Be(created.Id);

        var movement = await ctx.StockMovements.SingleAsync(m => m.ProductId == created.Id);
        movement.MovementType.Should().Be("INITIAL_STOCK");
        movement.QuantityChange.Should().Be(24m);
        movement.StockAfter.Should().Be(24m);
    }

    [Fact]
    public async Task CheckoutAsync_CashWithItemDiscounts_ShouldDeductStock_LogMovements_AndComputeChange()
    {
        var prodA = Guid.NewGuid();
        var prodB = Guid.NewGuid();

        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Products.AddRange(
                new Product { Id = prodA, Name = "Basmati Rice 5kg", Barcode = "10001", Category = "Grains", Unit = "bag", CostPrice = 700m, SellingPrice = 850m, StockQuantity = 10m, IsActive = true },
                new Product { Id = prodB, Name = "Sunflower Oil 1L", Barcode = "10002", Category = "Oils", Unit = "ltr", CostPrice = 240m, SellingPrice = 280m, StockQuantity = 8m, IsActive = true }
            );
            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var svc = CreatePosService(ctx);

        // 2 * 850 (-50 disc) = 1650; 1 * 280 (-0 disc) = 280 -> subtotal 1980, itemDisc 50, orderDisc 30 -> grandTotal 1900
        var invoice = await svc.CheckoutAsync(new PosCheckoutRequest(
            PaymentMethod: PosPaymentMethod.Cash,
            CustomerId: null,
            Items:
            [
                new PosCheckoutItemRequest(prodA, Quantity: 2m, UnitPrice: 850m, Discount: 50m),
                new PosCheckoutItemRequest(prodB, Quantity: 1m, UnitPrice: 280m, Discount: 0m)
            ],
            OrderDiscount: 30m,
            TaxAmount: 0m,
            AmountTendered: 2000m,
            Notes: "Counter cash bill"
        ));

        invoice.InvoiceNumber.Should().StartWith("INV-");
        invoice.GrossSubtotal.Should().Be(1980m);
        invoice.ItemDiscountTotal.Should().Be(50m);
        invoice.OrderDiscount.Should().Be(30m);
        invoice.TotalDiscount.Should().Be(80m);
        invoice.GrandTotal.Should().Be(1900m);
        invoice.AmountTendered.Should().Be(2000m);
        invoice.ChangeDue.Should().Be(100m);

        await using var verifyCtx = CreateDbContext();
        (await verifyCtx.Products.SingleAsync(p => p.Id == prodA)).StockQuantity.Should().Be(8m);
        (await verifyCtx.Products.SingleAsync(p => p.Id == prodB)).StockQuantity.Should().Be(7m);

        var movements = await verifyCtx.StockMovements.Where(m => m.ReferenceId == invoice.InvoiceNumber).ToListAsync();
        movements.Should().HaveCount(2);
        movements.Should().Contain(m => m.ProductId == prodA && m.MovementType == "SALE" && m.QuantityChange == -2m && m.StockAfter == 8m);
        movements.Should().Contain(m => m.ProductId == prodB && m.MovementType == "SALE" && m.QuantityChange == -1m && m.StockAfter == 7m);
    }

    [Fact]
    public async Task CheckoutAsync_WhenInsufficientStock_ShouldThrowAndRollbackEntireTransaction()
    {
        var prodId = Guid.NewGuid();
        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Products.Add(new Product
            {
                Id = prodId,
                Name = "Limited Ghee Jar",
                Barcode = "890555",
                Category = "Oils & Ghee",
                Unit = "pcs",
                CostPrice = 500m,
                SellingPrice = 650m,
                StockQuantity = 5m,
                IsActive = true
            });
            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var svc = CreatePosService(ctx);

        // Two lines requesting 3 + 3 = 6 > available 5
        Func<Task> act = () => svc.CheckoutAsync(new PosCheckoutRequest(
            PaymentMethod: PosPaymentMethod.Cash,
            CustomerId: null,
            Items:
            [
                new PosCheckoutItemRequest(prodId, Quantity: 3m, UnitPrice: 650m),
                new PosCheckoutItemRequest(prodId, Quantity: 3m, UnitPrice: 650m)
            ]
        ));

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*Insufficient stock*Limited Ghee Jar*");

        await using var verifyCtx = CreateDbContext();
        (await verifyCtx.Products.SingleAsync(p => p.Id == prodId)).StockQuantity.Should().Be(5m);
        (await verifyCtx.Sales.CountAsync()).Should().Be(0);
        (await verifyCtx.StockMovements.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task CheckoutAsync_WithKhataPayment_ShouldAtomicallyDeductStock_AndPostCreditSaleToCustomerKhata()
    {
        var customerId = Guid.NewGuid();
        var productId = Guid.NewGuid();

        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.Add(new Customer
            {
                Id = customerId,
                Name = "Kiran Maharjan",
                Phone = "9841556677",
                RfidTag = "RFID-POS-09",
                CreditLimit = 10000m,
                CurrentBalance = 1200m,
                LedgerVersion = 2,
                IsActive = true
            });

            seedCtx.Products.Add(new Product
            {
                Id = productId,
                Name = " Pokhara Masino Rice 25kg",
                Barcode = "890777888",
                Category = "Grains & Rice",
                Unit = "bag",
                CostPrice = 1800m,
                SellingPrice = 2150m,
                StockQuantity = 15m,
                IsActive = true
            });

            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var svc = CreatePosService(ctx);

        // Act: Buy 2 bags @ 2150 with Rs. 100 discount = 4200 on Khata
        var invoice = await svc.CheckoutAsync(new PosCheckoutRequest(
            PaymentMethod: PosPaymentMethod.Khata,
            CustomerId: customerId,
            Items: [new PosCheckoutItemRequest(productId, Quantity: 2m, UnitPrice: 2150m, Discount: 100m)],
            Notes: "Monthly ration on Khata"
        ));

        // Assert Invoice response
        invoice.PaymentMethod.Should().Be(PosPaymentMethod.Khata);
        invoice.GrandTotal.Should().Be(4200m);
        invoice.CustomerPreviousBalance.Should().Be(1200m);
        invoice.CustomerBalanceAfter.Should().Be(5400m);
        invoice.KhataTransactionId.Should().NotBeNull();

        // Assert Database Atomicity: Stock deducted + Customer balance updated + KhataTransaction appended
        await using var verifyCtx = CreateDbContext();
        var updatedProduct = await verifyCtx.Products.SingleAsync(p => p.Id == productId);
        updatedProduct.StockQuantity.Should().Be(13m);

        var updatedCustomer = await verifyCtx.Customers.SingleAsync(c => c.Id == customerId);
        updatedCustomer.CurrentBalance.Should().Be(5400m);
        updatedCustomer.LedgerVersion.Should().Be(3);

        var khataTx = await verifyCtx.KhataTransactions.SingleAsync(t => t.Id == invoice.KhataTransactionId!.Value);
        khataTx.EntryType.Should().Be(KhataEntryType.CreditSale);
        khataTx.Amount.Should().Be(4200m);
        khataTx.SignedDelta.Should().Be(4200m);
        khataTx.BalanceBefore.Should().Be(1200m);
        khataTx.BalanceAfter.Should().Be(5400m);
        khataTx.LedgerSequence.Should().Be(3);
        khataTx.ReferenceNumber.Should().Be(invoice.InvoiceNumber);
    }

    [Fact]
    public async Task CheckoutAsync_WhenKhataExceedsCreditLimit_ShouldRollbackStockDeductionCompletely()
    {
        var customerId = Guid.NewGuid();
        var productId = Guid.NewGuid();

        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.Add(new Customer
            {
                Id = customerId,
                Name = "Near Limit Customer",
                Phone = "9809998877",
                CreditLimit = 2000m,
                CurrentBalance = 1800m,
                IsActive = true
            });

            seedCtx.Products.Add(new Product
            {
                Id = productId,
                Name = "Mustard Oil Carton",
                Barcode = "890999111",
                Category = "Oils & Ghee",
                Unit = "box",
                CostPrice = 400m,
                SellingPrice = 500m,
                StockQuantity = 10m,
                IsActive = true
            });

            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var svc = CreatePosService(ctx);

        // 1800 + 500 = 2300 > 2000 limit
        Func<Task> act = () => svc.CheckoutAsync(new PosCheckoutRequest(
            PaymentMethod: PosPaymentMethod.Khata,
            CustomerId: customerId,
            Items: [new PosCheckoutItemRequest(productId, Quantity: 1m, UnitPrice: 500m)]
        ));

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*Credit limit exceeded*");

        // Verify product stock was NOT decremented (full rollback)
        await using var verifyCtx = CreateDbContext();
        (await verifyCtx.Products.SingleAsync(p => p.Id == productId)).StockQuantity.Should().Be(10m);
        (await verifyCtx.Customers.SingleAsync(c => c.Id == customerId)).CurrentBalance.Should().Be(1800m);
        (await verifyCtx.KhataTransactions.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task ConcurrentPosCheckouts_CompetingForLimitedStock_ShouldNeverOversellOrDriftKhata()
    {
        var customerId = Guid.NewGuid();
        var productId = Guid.NewGuid();

        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.Add(new Customer
            {
                Id = customerId,
                Name = "Concurrent POS Customer",
                Phone = "9841777777",
                CreditLimit = 100000m,
                CurrentBalance = 500m,
                LedgerVersion = 0,
                IsActive = true
            });

            seedCtx.Products.Add(new Product
            {
                Id = productId,
                Name = "Limited Flash Deal Pack",
                Barcode = "890111222",
                Category = "General",
                Unit = "pcs",
                CostPrice = 80m,
                SellingPrice = 100m,
                StockQuantity = 6m, // Only 6 units in stock!
                IsActive = true
            });

            await seedCtx.SaveChangesAsync();
        }

        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var tasks = Enumerable.Range(0, 10).Select(_ => Task.Run(async () =>
        {
            await gate.Task;
            await using var ctx = CreateDbContext();
            var svc = CreatePosService(ctx);
            try
            {
                var inv = await svc.CheckoutAsync(new PosCheckoutRequest(
                    PaymentMethod: PosPaymentMethod.Khata,
                    CustomerId: customerId,
                    Items: [new PosCheckoutItemRequest(productId, Quantity: 1m, UnitPrice: 100m)]
                ));
                return (Success: true, Invoice: (PosInvoiceDto?)inv);
            }
            catch (InvalidOperationException ex) when (ex.Message.Contains("Insufficient stock"))
            {
                return (Success: false, Invoice: null);
            }
        })).ToArray();

        gate.SetResult();
        var results = await Task.WhenAll(tasks);

        results.Count(r => r.Success).Should().Be(6);
        results.Count(r => !r.Success).Should().Be(4);

        await using var verifyCtx = CreateDbContext();
        var prod = await verifyCtx.Products.SingleAsync(p => p.Id == productId);
        prod.StockQuantity.Should().Be(0m);

        var cust = await verifyCtx.Customers.SingleAsync(c => c.Id == customerId);
        cust.CurrentBalance.Should().Be(500m + (6 * 100m));
        cust.LedgerVersion.Should().Be(6);

        (await verifyCtx.StockMovements.CountAsync(m => m.ProductId == productId && m.MovementType == "SALE")).Should().Be(6);
    }
}
