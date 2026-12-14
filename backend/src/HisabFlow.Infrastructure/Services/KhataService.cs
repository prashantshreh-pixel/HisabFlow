using System.Data;
using System.Data.Common;
using System.Text.Json;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.Common.Interfaces;
using HisabFlow.Application.Common.Models;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Entities;
using HisabFlow.Domain.Enums;
using HisabFlow.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HisabFlow.Infrastructure.Services;

public class KhataService : IKhataService
{
    private const int MaxConcurrencyRetries = 40;

    private readonly HisabFlowDbContext _dbContext;
    private readonly IAuditRepository? _auditRepo;
    private readonly IReportRepository? _reportRepo;
    private readonly ICurrentUserService _currentUser;

    public KhataService(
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

    public async Task<KhataOverviewResponseDto> GetCustomerOverviewAsync(
        string? search = null,
        string? filter = null,
        string? sortBy = "balance_desc",
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var activeCustomers = await _dbContext.Customers
            .AsNoTracking()
            .Where(c => c.IsActive)
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.Phone,
                c.Address,
                c.RfidTag,
                c.CreditLimit,
                c.CurrentBalance,
                c.CreatedAt,
                c.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        var txRows = await _dbContext.KhataTransactions
            .AsNoTracking()
            .Select(t => new
            {
                t.CustomerId,
                t.EntryType,
                t.Amount,
                t.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var txStatsByCustomer = txRows
            .GroupBy(t => t.CustomerId)
            .ToDictionary(
                g => g.Key,
                g => (
                    TotalCreditGiven: g.Where(x => x.EntryType == KhataEntryType.CreditSale).Sum(x => x.Amount),
                    TotalPaymentsReceived: g.Where(x => x.EntryType == KhataEntryType.PaymentReceived).Sum(x => x.Amount),
                    TransactionCount: g.Count(),
                    LastTransactionAt: (DateTime?)g.Max(x => x.CreatedAt)
                )
            );

        decimal totalMarketReceivable = activeCustomers.Where(c => c.CurrentBalance > 0m).Sum(c => c.CurrentBalance);
        decimal totalAdvanceCredits = activeCustomers.Where(c => c.CurrentBalance < 0m).Sum(c => -c.CurrentBalance);
        int activeDebtorsCount = activeCustomers.Count(c => c.CurrentBalance > 0m);
        int overLimitCount = activeCustomers.Count(c => c.CreditLimit > 0m && c.CurrentBalance > c.CreditLimit);
        int settledCount = activeCustomers.Count(c => c.CurrentBalance <= 0m);
        int totalCustomersCount = activeCustomers.Count;

        var summaries = activeCustomers.Select(c =>
        {
            var hasStats = txStatsByCustomer.TryGetValue(c.Id, out var stats);
            var isOverLimit = c.CreditLimit > 0m && c.CurrentBalance > c.CreditLimit;

            return new CustomerLedgerSummaryDto(
                c.Id,
                c.Name,
                c.Phone,
                c.Address,
                c.RfidTag,
                c.CreditLimit,
                c.CurrentBalance,
                hasStats ? stats.TotalCreditGiven : 0m,
                hasStats ? stats.TotalPaymentsReceived : 0m,
                hasStats ? stats.TransactionCount : 0,
                isOverLimit,
                hasStats ? stats.LastTransactionAt : null,
                c.CreatedAt,
                c.UpdatedAt
            );
        });

        // Search by customer name, phone, RFID tag, or address
        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim();
            summaries = summaries.Where(s =>
                s.Name.Contains(q, StringComparison.OrdinalIgnoreCase)
                || s.Phone.Contains(q, StringComparison.OrdinalIgnoreCase)
                || (!string.IsNullOrEmpty(s.RfidTag) && s.RfidTag.Contains(q, StringComparison.OrdinalIgnoreCase))
                || (!string.IsNullOrEmpty(s.Address) && s.Address.Contains(q, StringComparison.OrdinalIgnoreCase)));
        }

        // Filter mode
        var normalizedFilter = (filter ?? "all").Trim().ToLowerInvariant();
        summaries = normalizedFilter switch
        {
            "due" or "due_only" => summaries.Where(s => s.CurrentBalance > 0m),
            "over_limit" or "overlimit" => summaries.Where(s => s.IsOverLimit),
            "settled" => summaries.Where(s => s.CurrentBalance <= 0m),
            _ => summaries
        };

        // Sorting (default: highest due balance first)
        var normalizedSort = (sortBy ?? "balance_desc").Trim().ToLowerInvariant();
        var ordered = normalizedSort switch
        {
            "balance_asc" => summaries.OrderBy(s => s.CurrentBalance).ThenBy(s => s.Name),
            "name" or "name_asc" => summaries.OrderBy(s => s.Name).ThenByDescending(s => s.CurrentBalance),
            "recent" => summaries.OrderByDescending(s => s.LastTransactionAt ?? s.UpdatedAt).ThenByDescending(s => s.CurrentBalance),
            _ => summaries.OrderByDescending(s => s.CurrentBalance).ThenBy(s => s.Name)
        };

        var filteredList = ordered.ToList();
        var filteredCount = filteredList.Count;
        var totalPages = filteredCount == 0 ? 0 : (int)Math.Ceiling(filteredCount / (double)pageSize);
        var pagedItems = filteredList
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToList();

        return new KhataOverviewResponseDto(
            totalMarketReceivable,
            totalAdvanceCredits,
            activeDebtorsCount,
            overLimitCount,
            settledCount,
            totalCustomersCount,
            new PagedResult<CustomerLedgerSummaryDto>(pagedItems, page, pageSize, filteredCount, totalPages)
        );
    }

    public async Task<CustomerLedgerSummaryDto?> GetCustomerSummaryAsync(
        Guid customerId,
        CancellationToken cancellationToken = default)
    {
        var customer = await _dbContext.Customers
            .AsNoTracking()
            .SingleOrDefaultAsync(c => c.Id == customerId && c.IsActive, cancellationToken);

        if (customer == null) return null;

        var txRows = await _dbContext.KhataTransactions
            .AsNoTracking()
            .Where(t => t.CustomerId == customerId)
            .Select(t => new { t.EntryType, t.Amount, t.CreatedAt })
            .ToListAsync(cancellationToken);

        var totalCreditGiven = txRows.Where(x => x.EntryType == KhataEntryType.CreditSale).Sum(x => x.Amount);
        var totalPaymentsReceived = txRows.Where(x => x.EntryType == KhataEntryType.PaymentReceived).Sum(x => x.Amount);
        var lastTxAt = txRows.Count > 0 ? txRows.Max(x => x.CreatedAt) : (DateTime?)null;
        var isOverLimit = customer.CreditLimit > 0m && customer.CurrentBalance > customer.CreditLimit;

        return new CustomerLedgerSummaryDto(
            customer.Id,
            customer.Name,
            customer.Phone,
            customer.Address,
            customer.RfidTag,
            customer.CreditLimit,
            customer.CurrentBalance,
            totalCreditGiven,
            totalPaymentsReceived,
            txRows.Count,
            isOverLimit,
            lastTxAt,
            customer.CreatedAt,
            customer.UpdatedAt
        );
    }

    public async Task<PagedResult<KhataTransactionDto>> GetCustomerTransactionsAsync(
        Guid customerId,
        int page = 1,
        int pageSize = 20,
        KhataEntryType? entryType = null,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var customer = await _dbContext.Customers
            .AsNoTracking()
            .Where(c => c.Id == customerId && c.IsActive)
            .Select(c => new { c.Id, c.Name, c.Phone, c.RfidTag })
            .SingleOrDefaultAsync(cancellationToken);

        if (customer == null)
        {
            throw new KeyNotFoundException($"Customer with ID '{customerId}' was not found or is inactive.");
        }

        var query = _dbContext.KhataTransactions
            .AsNoTracking()
            .Where(t => t.CustomerId == customerId);

        if (entryType.HasValue)
        {
            query = query.Where(t => t.EntryType == entryType.Value);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var totalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)pageSize);

        var items = await query
            .OrderByDescending(t => t.LedgerSequence)
            .ThenByDescending(t => t.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(t => new KhataTransactionDto(
                t.Id,
                t.CustomerId,
                customer.Name,
                customer.Phone,
                customer.RfidTag,
                t.EntryType,
                t.Amount,
                t.SignedDelta,
                t.BalanceBefore,
                t.BalanceAfter,
                t.LedgerSequence,
                t.PaymentMethod,
                t.ReferenceNumber,
                t.Notes,
                t.CreatedBy,
                t.CreatedAt
            ))
            .ToListAsync(cancellationToken);

        return new PagedResult<KhataTransactionDto>(items, page, pageSize, totalCount, totalPages);
    }

    public Task<KhataTransactionDto> CreateEntryAsync(
        CreateKhataEntryRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.CustomerId == Guid.Empty)
            throw new ArgumentException("Customer ID is required.", nameof(request));

        if (!Enum.IsDefined(request.EntryType))
            throw new ArgumentException("Invalid Khata entry type.", nameof(request));

        if (request.EntryType is KhataEntryType.CreditSale or KhataEntryType.PaymentReceived && request.Amount <= 0m)
            throw new ArgumentException("Amount must be greater than zero.", nameof(request));

        if (request.EntryType == KhataEntryType.Adjustment && request.Amount == 0m)
            throw new ArgumentException("Adjustment amount must be non-zero.", nameof(request));

        return AppendTransactionAtomicallyAsync(
            request.CustomerId,
            request.EntryType,
            request.Amount,
            request.PaymentMethod,
            request.ReferenceNumber,
            request.Notes,
            cancellationToken);
    }

    public async Task<KhataSettlementReceiptDto> SettlePaymentAsync(
        SettleKhataPaymentRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.CustomerId == Guid.Empty)
            throw new ArgumentException("Customer ID is required.", nameof(request));

        if (request.Amount <= 0m)
            throw new ArgumentException("Settlement amount must be greater than zero.", nameof(request));

        var txDto = await AppendTransactionAtomicallyAsync(
            request.CustomerId,
            KhataEntryType.PaymentReceived,
            request.Amount,
            request.PaymentMethod,
            request.ReferenceNumber,
            string.IsNullOrWhiteSpace(request.Notes) ? "Khata Settlement Payment" : request.Notes,
            cancellationToken);

        var receiptNumber = BuildReceiptNumber(txDto);

        return new KhataSettlementReceiptDto(
            receiptNumber,
            txDto.Id,
            txDto.CustomerId,
            txDto.CustomerName,
            txDto.CustomerPhone,
            txDto.CustomerRfidTag,
            txDto.BalanceBefore,
            txDto.Amount,
            txDto.BalanceAfter,
            txDto.BalanceAfter <= 0m,
            txDto.PaymentMethod,
            txDto.ReferenceNumber,
            txDto.Notes,
            txDto.CreatedBy,
            txDto.CreatedAt,
            txDto
        );
    }

    public static decimal ComputeSignedDelta(KhataEntryType entryType, decimal amount) => entryType switch
    {
        KhataEntryType.CreditSale => Math.Abs(amount),
        KhataEntryType.PaymentReceived => -Math.Abs(amount),
        KhataEntryType.Adjustment => amount,
        _ => throw new ArgumentOutOfRangeException(nameof(entryType), entryType, "Unsupported Khata entry type.")
    };

    private async Task<KhataTransactionDto> AppendTransactionAtomicallyAsync(
        Guid customerId,
        KhataEntryType entryType,
        decimal amount,
        PaymentMethod paymentMethod,
        string? referenceNumber,
        string? notes,
        CancellationToken cancellationToken)
    {
        var signedDelta = ComputeSignedDelta(entryType, amount);
        var normalizedAmount = entryType == KhataEntryType.Adjustment ? amount : Math.Abs(amount);
        var cleanRef = string.IsNullOrWhiteSpace(referenceNumber) ? null : referenceNumber.Trim();
        var cleanNotes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        var actor = string.IsNullOrWhiteSpace(_currentUser.Username) ? "system" : _currentUser.Username;
        var isSqlServer = _dbContext.Database.IsSqlServer();

        for (var attempt = 1; attempt <= MaxConcurrencyRetries; attempt++)
        {
            _dbContext.ChangeTracker.Clear();
            var strategy = _dbContext.Database.CreateExecutionStrategy();

            try
            {
                var result = await strategy.ExecuteAsync(async () =>
                {
                    await using var tx = isSqlServer
                        ? await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken)
                        : await _dbContext.Database.BeginTransactionAsync(cancellationToken);

                    try
                    {
                        Customer? customer;
                        if (isSqlServer)
                        {
                            customer = await _dbContext.Customers
                                .FromSqlInterpolated(
                                    $"SELECT id, name, phone, address, rfid_tag, credit_limit, current_balance, ledger_version, is_active, created_at, updated_at FROM customers WITH (UPDLOCK, ROWLOCK) WHERE id = {customerId} AND is_active = 1")
                                .SingleOrDefaultAsync(cancellationToken);
                        }
                        else
                        {
                            customer = await _dbContext.Customers
                                .SingleOrDefaultAsync(c => c.Id == customerId && c.IsActive, cancellationToken);
                        }

                        if (customer == null)
                        {
                            throw new KeyNotFoundException($"Customer with ID '{customerId}' was not found or is inactive.");
                        }

                        var now = DateTime.UtcNow;
                        var balanceBefore = customer.CurrentBalance;
                        var balanceAfter = balanceBefore + signedDelta;
                        var nextSequence = customer.LedgerVersion + 1;

                        customer.CurrentBalance = balanceAfter;
                        customer.LedgerVersion = nextSequence;
                        customer.UpdatedAt = now;

                        var khataTx = new KhataTransaction
                        {
                            Id = Guid.NewGuid(),
                            CustomerId = customer.Id,
                            EntryType = entryType,
                            Amount = normalizedAmount,
                            SignedDelta = signedDelta,
                            BalanceBefore = balanceBefore,
                            BalanceAfter = balanceAfter,
                            LedgerSequence = nextSequence,
                            PaymentMethod = paymentMethod,
                            ReferenceNumber = cleanRef,
                            Notes = cleanNotes,
                            CreatedBy = actor,
                            CreatedAt = now
                        };

                        _dbContext.KhataTransactions.Add(khataTx);

                        if (signedDelta != 0m)
                        {
                            _dbContext.CustomerLedgerEntries.Add(new CustomerLedgerEntry
                            {
                                Id = khataTx.Id,
                                CustomerId = customer.Id,
                                Type = signedDelta > 0m ? TransactionType.Debit : TransactionType.Credit,
                                Amount = Math.Abs(signedDelta),
                                BalanceAfter = balanceAfter,
                                PaymentMethod = paymentMethod,
                                Particulars = cleanNotes ?? GetDefaultNotes(entryType),
                                BillNumber = cleanRef,
                                TransactionDate = now,
                                CreatedAt = now
                            });
                        }

                        await _dbContext.SaveChangesAsync(cancellationToken);
                        await tx.CommitAsync(cancellationToken);

                        return new KhataTransactionDto(
                            khataTx.Id,
                            customer.Id,
                            customer.Name,
                            customer.Phone,
                            customer.RfidTag,
                            khataTx.EntryType,
                            khataTx.Amount,
                            khataTx.SignedDelta,
                            khataTx.BalanceBefore,
                            khataTx.BalanceAfter,
                            khataTx.LedgerSequence,
                            khataTx.PaymentMethod,
                            khataTx.ReferenceNumber,
                            khataTx.Notes,
                            khataTx.CreatedBy,
                            khataTx.CreatedAt
                        );
                    }
                    catch
                    {
                        await SafeRollbackAsync(tx, cancellationToken);
                        throw;
                    }
                });

                await TryLogAuditAsync(result, cancellationToken);
                _reportRepo?.InvalidateCache();
                return result;
            }
            catch (Exception ex) when (attempt < MaxConcurrencyRetries && IsRetryableConcurrencyException(ex))
            {
                _dbContext.ChangeTracker.Clear();
                var delayMs = Math.Min(120, (attempt * 4) + Random.Shared.Next(2, 14));
                await Task.Delay(delayMs, cancellationToken);
            }
        }

        throw new InvalidOperationException("Unable to commit Khata transaction due to concurrent updates. Please try again.");
    }

    private static async Task SafeRollbackAsync(IDbContextTransaction tx, CancellationToken cancellationToken)
    {
        try
        {
            await tx.RollbackAsync(cancellationToken);
        }
        catch
        {
            // Ignore secondary rollback errors when the provider has already rolled back the transaction
        }
    }

    private async Task TryLogAuditAsync(KhataTransactionDto txDto, CancellationToken cancellationToken)
    {
        if (_auditRepo == null) return;

        try
        {
            var action = txDto.EntryType switch
            {
                KhataEntryType.CreditSale => "KHATA_CREDIT_SALE",
                KhataEntryType.PaymentReceived => "KHATA_SETTLEMENT",
                KhataEntryType.Adjustment => "KHATA_ADJUSTMENT",
                _ => "KHATA_ENTRY"
            };

            await _auditRepo.LogAsync(new CreateAuditLogRequest(
                "KhataTransaction",
                txDto.Id.ToString(),
                action,
                JsonSerializer.Serialize(new
                {
                    txDto.CustomerId,
                    EntryType = txDto.EntryType.ToString(),
                    txDto.Amount,
                    txDto.BalanceBefore,
                    txDto.BalanceAfter,
                    txDto.LedgerSequence
                }),
                txDto.CreatedBy
            ), cancellationToken);
        }
        catch
        {
            // Audit logging should not roll back an already-committed ledger transaction
        }
    }

    private static string BuildReceiptNumber(KhataTransactionDto tx)
    {
        var shortCode = tx.Id.ToString("N")[..4].ToUpperInvariant();
        return $"KHT-{tx.CreatedAt:yyyyMMdd}-{tx.LedgerSequence:D4}-{shortCode}";
    }

    private static string GetDefaultNotes(KhataEntryType entryType) => entryType switch
    {
        KhataEntryType.CreditSale => "Khata Credit Sale",
        KhataEntryType.PaymentReceived => "Khata Payment Settlement",
        KhataEntryType.Adjustment => "Khata Balance Adjustment",
        _ => "Khata Ledger Entry"
    };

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
                    || msg.Contains("UNIQUE constraint failed: khata_transactions", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }

            current = current.InnerException;
        }

        return false;
    }
}
