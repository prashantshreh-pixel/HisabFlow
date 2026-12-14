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

public class KhataConcurrencyAndLedgerTests : IDisposable
{
    private readonly string _dbFilePath;
    private readonly string _connectionString;
    private readonly ICurrentUserService _currentUser;

    public KhataConcurrencyAndLedgerTests()
    {
        _dbFilePath = Path.Combine(Path.GetTempPath(), $"hisabflow_khata_test_{Guid.NewGuid():N}.db");
        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = _dbFilePath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Cache = SqliteCacheMode.Shared,
            DefaultTimeout = 10
        }.ToString();

        var mockUser = new Mock<ICurrentUserService>();
        mockUser.SetupGet(u => u.Username).Returns("qa-cashier");
        mockUser.SetupGet(u => u.UserId).Returns("usr_qa");
        mockUser.SetupGet(u => u.Role).Returns("ADMIN");
        _currentUser = mockUser.Object;

        InitializeSchema();
    }

    private void InitializeSchema()
    {
        using var context = CreateDbContext();
        context.Database.EnsureCreated();
        context.Database.ExecuteSqlRaw("PRAGMA journal_mode=WAL;");
        context.Database.ExecuteSqlRaw("PRAGMA busy_timeout=5000;");
    }

    private HisabFlowDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<HisabFlowDbContext>()
            .UseSqlite(_connectionString)
            .Options;
        return new HisabFlowDbContext(options);
    }

    private KhataService CreateService(HisabFlowDbContext dbContext)
        => new(dbContext, auditRepo: null, reportRepo: null, currentUser: _currentUser);

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        TryDeleteFile(_dbFilePath);
        TryDeleteFile($"{_dbFilePath}-wal");
        TryDeleteFile($"{_dbFilePath}-shm");
    }

    private static void TryDeleteFile(string path)
    {
        try
        {
            if (File.Exists(path))
                File.Delete(path);
        }
        catch
        {
            // Ignore cleanup lock races on Windows temp files
        }
    }

    [Fact]
    public async Task ConcurrentCreditEntriesAndPartialSettlements_ShouldCalculateBalanceAfterWithZeroDrift()
    {
        // Arrange
        const decimal initialBalance = 1000.00m;
        var customerId = Guid.NewGuid();

        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.Add(new Customer
            {
                Id = customerId,
                Name = "Aarav Shrestha",
                Phone = "9841001122",
                Address = "Lalitpur",
                RfidTag = "RFID-CONC-01",
                CreditLimit = 50000m,
                CurrentBalance = initialBalance,
                LedgerVersion = 0,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            });
            await seedCtx.SaveChangesAsync();
        }

        // Prepare 30 concurrent operations (15 credit sales + 12 partial settlements + 3 adjustments)
        decimal[] creditAmounts =
        [
            125.50m, 250.25m, 75.10m, 400.00m, 19.95m,
            310.40m, 88.80m, 500.00m, 64.15m, 145.60m,
            220.00m, 99.99m, 15.01m, 333.33m, 66.67m
        ];

        decimal[] settlementAmounts =
        [
            80.25m, 150.00m, 45.50m, 200.00m, 120.75m, 95.00m,
            60.40m, 175.10m, 110.00m, 55.25m, 130.00m, 42.75m
        ];

        decimal[] adjustmentAmounts = [45.00m, -30.50m, 10.25m];

        var expectedFinalBalance = initialBalance
            + creditAmounts.Sum()
            - settlementAmounts.Sum()
            + adjustmentAmounts.Sum();

        var totalOperations = creditAmounts.Length + settlementAmounts.Length + adjustmentAmounts.Length;
        var startGate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        var tasks = new List<Task<decimal>>(totalOperations);

        for (var i = 0; i < creditAmounts.Length; i++)
        {
            var amount = creditAmounts[i];
            var index = i;
            tasks.Add(Task.Run(async () =>
            {
                await startGate.Task;
                await using var ctx = CreateDbContext();
                var svc = CreateService(ctx);
                var tx = await svc.CreateEntryAsync(new CreateKhataEntryRequest(
                    customerId,
                    KhataEntryType.CreditSale,
                    amount,
                    PaymentMethod.CreditNote,
                    $"CR-{index:D2}",
                    $"Concurrent credit #{index}"
                ));
                tx.SignedDelta.Should().Be(amount);
                tx.BalanceAfter.Should().Be(tx.BalanceBefore + amount);
                return tx.BalanceAfter;
            }));
        }

        for (var i = 0; i < settlementAmounts.Length; i++)
        {
            var amount = settlementAmounts[i];
            var index = i;
            tasks.Add(Task.Run(async () =>
            {
                await startGate.Task;
                await using var ctx = CreateDbContext();
                var svc = CreateService(ctx);
                var receipt = await svc.SettlePaymentAsync(new SettleKhataPaymentRequest(
                    customerId,
                    amount,
                    index % 2 == 0 ? PaymentMethod.Cash : PaymentMethod.QrPayment,
                    $"PAY-{index:D2}",
                    $"Concurrent partial settlement #{index}"
                ));
                receipt.AmountPaid.Should().Be(amount);
                receipt.RemainingBalance.Should().Be(receipt.PreviousBalance - amount);
                receipt.Transaction.BalanceAfter.Should().Be(receipt.RemainingBalance);
                return receipt.RemainingBalance;
            }));
        }

        for (var i = 0; i < adjustmentAmounts.Length; i++)
        {
            var amount = adjustmentAmounts[i];
            var index = i;
            tasks.Add(Task.Run(async () =>
            {
                await startGate.Task;
                await using var ctx = CreateDbContext();
                var svc = CreateService(ctx);
                var tx = await svc.CreateEntryAsync(new CreateKhataEntryRequest(
                    customerId,
                    KhataEntryType.Adjustment,
                    amount,
                    PaymentMethod.CreditNote,
                    $"ADJ-{index:D2}",
                    $"Concurrent adjustment #{index}"
                ));
                tx.SignedDelta.Should().Be(amount);
                tx.BalanceAfter.Should().Be(tx.BalanceBefore + amount);
                return tx.BalanceAfter;
            }));
        }

        // Act: release all 30 concurrent workers simultaneously
        startGate.SetResult();
        await Task.WhenAll(tasks);

        // Assert: verify ZERO drift across Customer.CurrentBalance and the entire immutable ledger chain
        await using var verifyCtx = CreateDbContext();
        var customer = await verifyCtx.Customers.AsNoTracking().SingleAsync(c => c.Id == customerId);
        var ledgerRows = await verifyCtx.KhataTransactions
            .AsNoTracking()
            .Where(t => t.CustomerId == customerId)
            .OrderBy(t => t.LedgerSequence)
            .ToListAsync();

        customer.CurrentBalance.Should().Be(expectedFinalBalance);
        customer.LedgerVersion.Should().Be(totalOperations);
        ledgerRows.Should().HaveCount(totalOperations);

        // Every sequence number 1..N must be contiguous and form an unbroken BalanceBefore -> BalanceAfter chain
        var runningBalance = initialBalance;
        for (var seq = 1; seq <= totalOperations; seq++)
        {
            var row = ledgerRows[seq - 1];
            row.LedgerSequence.Should().Be(seq);
            row.BalanceBefore.Should().Be(runningBalance, $"drift detected before ledger sequence #{seq}");
            row.BalanceAfter.Should().Be(runningBalance + row.SignedDelta, $"drift detected at ledger sequence #{seq}");
            runningBalance = row.BalanceAfter;
        }

        runningBalance.Should().Be(expectedFinalBalance);
        ledgerRows.Last().BalanceAfter.Should().Be(customer.CurrentBalance);
    }

    [Fact]
    public async Task PartialAndFullSettlement_ShouldProduceAccurateReceiptAndLedgerSummary()
    {
        // Arrange
        var customerId = Guid.NewGuid();
        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.Add(new Customer
            {
                Id = customerId,
                Name = "Sita Gurung",
                Phone = "9851223344",
                RfidTag = "RFID-7788",
                CreditLimit = 5000m,
                CurrentBalance = 0m,
                IsActive = true
            });
            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var service = CreateService(ctx);

        // Act 1: Credit Sale of 1500.50
        var creditTx = await service.CreateEntryAsync(new CreateKhataEntryRequest(
            customerId, KhataEntryType.CreditSale, 1500.50m, PaymentMethod.CreditNote, "INV-101", "Groceries"));

        // Act 2: Partial settlement of 600.25
        var partialReceipt = await service.SettlePaymentAsync(new SettleKhataPaymentRequest(
            customerId, 600.25m, PaymentMethod.QrPayment, "FP-991", "Partial QR settlement"));

        // Act 3: Full remaining settlement of 900.25
        var fullReceipt = await service.SettlePaymentAsync(new SettleKhataPaymentRequest(
            customerId, 900.25m, PaymentMethod.Cash, "CASH-02", "Final balance clear"));

        var summary = await service.GetCustomerSummaryAsync(customerId);

        // Assert
        creditTx.BalanceBefore.Should().Be(0m);
        creditTx.BalanceAfter.Should().Be(1500.50m);

        partialReceipt.ReceiptNumber.Should().StartWith("KHT-");
        partialReceipt.PreviousBalance.Should().Be(1500.50m);
        partialReceipt.AmountPaid.Should().Be(600.25m);
        partialReceipt.RemainingBalance.Should().Be(900.25m);
        partialReceipt.IsFullySettled.Should().BeFalse();

        fullReceipt.PreviousBalance.Should().Be(900.25m);
        fullReceipt.AmountPaid.Should().Be(900.25m);
        fullReceipt.RemainingBalance.Should().Be(0m);
        fullReceipt.IsFullySettled.Should().BeTrue();

        summary.Should().NotBeNull();
        summary!.CurrentBalance.Should().Be(0m);
        summary.TotalCreditGiven.Should().Be(1500.50m);
        summary.TotalPaymentsReceived.Should().Be(1500.50m);
        summary.TransactionCount.Should().Be(3);
        summary.RfidTag.Should().Be("RFID-7788");
    }

    [Fact]
    public async Task GetCustomerOverview_ShouldSortByHighestDueBalance_AndFilterByNamePhoneOrRfidTag()
    {
        // Arrange
        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.AddRange(
                new Customer { Id = Guid.NewGuid(), Name = "Bikash Karki", Phone = "9801111111", RfidTag = "RFID-101", CreditLimit = 2000m, CurrentBalance = 500m, IsActive = true },
                new Customer { Id = Guid.NewGuid(), Name = "Nabin Tamang", Phone = "9802222222", RfidTag = "RFID-202", CreditLimit = 3000m, CurrentBalance = 4200m, IsActive = true },
                new Customer { Id = Guid.NewGuid(), Name = "Mina Rai", Phone = "9803333333", RfidTag = "RFID-303", CreditLimit = 5000m, CurrentBalance = 0m, IsActive = true },
                new Customer { Id = Guid.NewGuid(), Name = "Advance Buyer", Phone = "9804444444", RfidTag = "RFID-404", CreditLimit = 5000m, CurrentBalance = -250m, IsActive = true }
            );
            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var service = CreateService(ctx);

        // Act
        var overview = await service.GetCustomerOverviewAsync();
        var rfidMatch = await service.GetCustomerOverviewAsync(search: "RFID-202");
        var overLimitOnly = await service.GetCustomerOverviewAsync(filter: "over_limit");

        // Assert
        overview.TotalMarketReceivable.Should().Be(4700m); // 4200 + 500 (excludes advance credit)
        overview.TotalAdvanceCredits.Should().Be(250m);
        overview.ActiveDebtorsCount.Should().Be(2);
        overview.OverLimitCount.Should().Be(1);
        overview.SettledCount.Should().Be(2);
        overview.Customers.Items.Select(c => c.Name).Should().ContainInOrder("Nabin Tamang", "Bikash Karki", "Mina Rai", "Advance Buyer");

        rfidMatch.Customers.Items.Should().ContainSingle(c => c.Name == "Nabin Tamang" && c.RfidTag == "RFID-202");
        overLimitOnly.Customers.Items.Should().ContainSingle(c => c.Name == "Nabin Tamang" && c.IsOverLimit);
    }

    [Fact]
    public async Task GetCustomerTransactions_ShouldReturnDeterministicPaginatedHistory()
    {
        // Arrange
        var customerId = Guid.NewGuid();
        await using (var seedCtx = CreateDbContext())
        {
            seedCtx.Customers.Add(new Customer
            {
                Id = customerId,
                Name = "Deepak Lama",
                Phone = "9849009900",
                CreditLimit = 10000m,
                CurrentBalance = 0m,
                IsActive = true
            });
            await seedCtx.SaveChangesAsync();
        }

        await using var ctx = CreateDbContext();
        var service = CreateService(ctx);

        for (var i = 1; i <= 25; i++)
        {
            if (i % 3 == 0)
            {
                await service.SettlePaymentAsync(new SettleKhataPaymentRequest(customerId, 50m, PaymentMethod.Cash, $"P-{i}", $"Payment {i}"));
            }
            else
            {
                await service.CreateEntryAsync(new CreateKhataEntryRequest(customerId, KhataEntryType.CreditSale, 100m, PaymentMethod.CreditNote, $"C-{i}", $"Credit {i}"));
            }
        }

        // Act
        var page1 = await service.GetCustomerTransactionsAsync(customerId, page: 1, pageSize: 10);
        var page2 = await service.GetCustomerTransactionsAsync(customerId, page: 2, pageSize: 10);
        var page3 = await service.GetCustomerTransactionsAsync(customerId, page: 3, pageSize: 10);
        var paymentsOnly = await service.GetCustomerTransactionsAsync(customerId, page: 1, pageSize: 20, entryType: KhataEntryType.PaymentReceived);

        // Assert
        page1.TotalCount.Should().Be(25);
        page1.TotalPages.Should().Be(3);
        page1.HasPreviousPage.Should().BeFalse();
        page1.HasNextPage.Should().BeTrue();
        page1.Items.Select(x => x.LedgerSequence).Should().Equal(25, 24, 23, 22, 21, 20, 19, 18, 17, 16);

        page2.HasPreviousPage.Should().BeTrue();
        page2.HasNextPage.Should().BeTrue();
        page2.Items.Select(x => x.LedgerSequence).Should().Equal(15, 14, 13, 12, 11, 10, 9, 8, 7, 6);

        page3.HasPreviousPage.Should().BeTrue();
        page3.HasNextPage.Should().BeFalse();
        page3.Items.Select(x => x.LedgerSequence).Should().Equal(5, 4, 3, 2, 1);

        paymentsOnly.TotalCount.Should().Be(8);
        paymentsOnly.Items.Should().OnlyContain(t => t.EntryType == KhataEntryType.PaymentReceived);
    }

    [Fact]
    public async Task CreateEntry_WithMissingCustomer_ShouldThrowKeyNotFoundException()
    {
        await using var ctx = CreateDbContext();
        var service = CreateService(ctx);

        Func<Task> act = () => service.CreateEntryAsync(new CreateKhataEntryRequest(
            Guid.NewGuid(),
            KhataEntryType.CreditSale,
            500m
        ));

        await act.Should().ThrowAsync<KeyNotFoundException>();
    }
}
