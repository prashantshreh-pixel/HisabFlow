using Dapper;
using HisabFlow.Application.Abstractions.Repositories;
using HisabFlow.Application.Common.Interfaces;
using HisabFlow.Application.Common.Models;
using HisabFlow.Application.DTOs;
using HisabFlow.Domain.Enums;
using HisabFlow.Infrastructure.Services;
using Microsoft.Data.SqlClient;
using System.Text.Json;

namespace HisabFlow.Infrastructure.Repositories;

public class CustomerRepository : ICustomerRepository
{
    private readonly IDbConnectionFactory _db;
    private readonly IAuditRepository _auditRepo;
    private readonly IReportRepository _reportRepo;
    private readonly ICurrentUserService _currentUser;

    private readonly record struct CustomerLockRecord(string Name, string Phone, decimal CurrentBalance);

    public CustomerRepository(IDbConnectionFactory db, IAuditRepository auditRepo, IReportRepository reportRepo, ICurrentUserService? currentUser = null)
    {
        _db = db;
        _auditRepo = auditRepo;
        _reportRepo = reportRepo;
        _currentUser = currentUser ?? new CurrentUserService(new Microsoft.AspNetCore.Http.HttpContextAccessor());
    }

    public async Task<PagedResult<CustomerDto>> GetPagedCustomersAsync(int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var offset = (page - 1) * pageSize;

        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            SELECT COUNT(1) FROM customers WHERE is_active = 1;

            SELECT 
                id AS Id,
                name AS Name,
                phone AS Phone,
                address AS Address,
                credit_limit AS CreditLimit,
                current_balance AS CurrentBalance,
                is_active AS IsActive,
                created_at AS CreatedAt,
                updated_at AS UpdatedAt,
                rfid_tag AS RfidTag
            FROM customers
            WHERE is_active = 1
            ORDER BY updated_at DESC
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;";

        using var multi = await conn.QueryMultipleAsync(new CommandDefinition(sql, new { Offset = offset, PageSize = pageSize }, cancellationToken: cancellationToken));
        var totalCount = await multi.ReadSingleAsync<int>();
        var items = (await multi.ReadAsync<CustomerDto>()).ToList();
        var totalPages = (int)Math.Ceiling(totalCount / (double)pageSize);

        return new PagedResult<CustomerDto>(items, page, pageSize, totalCount, totalPages);
    }

    public async Task<IReadOnlyList<CustomerDto>> GetAllCustomersAsync(CancellationToken cancellationToken = default)
    {
        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            SELECT 
                id AS Id,
                name AS Name,
                phone AS Phone,
                address AS Address,
                credit_limit AS CreditLimit,
                current_balance AS CurrentBalance,
                is_active AS IsActive,
                created_at AS CreatedAt,
                updated_at AS UpdatedAt,
                rfid_tag AS RfidTag
            FROM customers
            WHERE is_active = 1
            ORDER BY name ASC;";

        var result = await conn.QueryAsync<CustomerDto>(new CommandDefinition(sql, cancellationToken: cancellationToken));
        return result.ToList();
    }

    public async Task<CustomerDto?> GetCustomerByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            SELECT 
                id AS Id,
                name AS Name,
                phone AS Phone,
                address AS Address,
                credit_limit AS CreditLimit,
                current_balance AS CurrentBalance,
                is_active AS IsActive,
                created_at AS CreatedAt,
                updated_at AS UpdatedAt,
                rfid_tag AS RfidTag
            FROM customers
            WHERE id = @Id AND is_active = 1;";

        return await conn.QuerySingleOrDefaultAsync<CustomerDto>(new CommandDefinition(sql, new { Id = id }, cancellationToken: cancellationToken));
    }

    public async Task<CustomerDto> CreateCustomerAsync(CreateCustomerRequest request, CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var id = Guid.NewGuid();
        var cleanRfidTag = string.IsNullOrWhiteSpace(request.RfidTag) ? null : request.RfidTag.Trim();
        var initialLedgerVersion = request.InitialBalance > 0m ? 1L : 0L;

        using var conn = (SqlConnection)await _db.CreateConnectionAsync(cancellationToken);
        using var tx = (SqlTransaction)await conn.BeginTransactionAsync(cancellationToken);

        try
        {
            const string sql = @"
                INSERT INTO customers (id, name, phone, address, rfid_tag, credit_limit, current_balance, ledger_version, is_active, created_at, updated_at)
                VALUES (@Id, @Name, @Phone, @Address, @RfidTag, @CreditLimit, @InitialBalance, @LedgerVersion, 1, @CreatedAt, @UpdatedAt);";

            await conn.ExecuteAsync(new CommandDefinition(sql, new
            {
                Id = id,
                request.Name,
                request.Phone,
                request.Address,
                RfidTag = cleanRfidTag,
                request.CreditLimit,
                request.InitialBalance,
                LedgerVersion = initialLedgerVersion,
                CreatedAt = now,
                UpdatedAt = now
            }, tx, cancellationToken: cancellationToken));

            if (request.InitialBalance > 0)
            {
                var openingEntryId = Guid.NewGuid();
                var openingNotes = request.InitialNote ?? "Opening Credit Balance";

                const string ledgerSql = @"
                    INSERT INTO customer_ledger_entries (id, customer_id, type, amount, balance_after, payment_method, particulars, transaction_date, created_at)
                    VALUES (@Id, @CustomerId, @Type, @Amount, @BalanceAfter, @PaymentMethod, @Particulars, @TransactionDate, @CreatedAt);";

                await conn.ExecuteAsync(new CommandDefinition(ledgerSql, new
                {
                    Id = openingEntryId,
                    CustomerId = id,
                    Type = (int)TransactionType.Debit,
                    Amount = request.InitialBalance,
                    BalanceAfter = request.InitialBalance,
                    PaymentMethod = (int)PaymentMethod.Cash,
                    Particulars = openingNotes,
                    TransactionDate = now,
                    CreatedAt = now
                }, tx, cancellationToken: cancellationToken));

                const string khataSql = @"
                    INSERT INTO khata_transactions (
                        id, customer_id, entry_type, amount, signed_delta, balance_before, balance_after,
                        ledger_sequence, payment_method, reference_number, notes, created_by, created_at
                    )
                    VALUES (
                        @Id, @CustomerId, N'CreditSale', @Amount, @SignedDelta, 0.00, @BalanceAfter,
                        1, @PaymentMethod, NULL, @Notes, @CreatedBy, @CreatedAt
                    );";

                await conn.ExecuteAsync(new CommandDefinition(khataSql, new
                {
                    Id = openingEntryId,
                    CustomerId = id,
                    Amount = request.InitialBalance,
                    SignedDelta = request.InitialBalance,
                    BalanceAfter = request.InitialBalance,
                    PaymentMethod = (int)PaymentMethod.Cash,
                    Notes = openingNotes,
                    CreatedBy = _currentUser.Username,
                    CreatedAt = now
                }, tx, cancellationToken: cancellationToken));
            }

            await tx.CommitAsync(cancellationToken);

            await _auditRepo.LogAsync(new CreateAuditLogRequest(
                "Customer",
                id.ToString(),
                "CREATE",
                JsonSerializer.Serialize(new { request.Name, request.Phone, RfidTag = cleanRfidTag, request.CreditLimit, request.InitialBalance }),
                _currentUser.Username
            ), cancellationToken);

            _reportRepo.InvalidateCache();

            return new CustomerDto(
                id,
                request.Name,
                request.Phone,
                request.Address,
                request.CreditLimit,
                request.InitialBalance,
                true,
                now,
                now,
                cleanRfidTag
            );
        }
        catch (SqlException ex) when (ex.Number == 2627 || ex.Number == 2601)
        {
            await tx.RollbackAsync(cancellationToken);
            if (!string.IsNullOrEmpty(cleanRfidTag) && ex.Message.Contains("ux_customers_rfid_tag", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"RFID tag '{cleanRfidTag}' is already assigned to another customer.");
            }
            throw new InvalidOperationException($"Phone number '{request.Phone}' is already registered to another customer.");
        }
        catch
        {
            await tx.RollbackAsync(cancellationToken);
            throw;
        }
    }

    public async Task<CustomerStatementDto?> GetCustomerStatementAsync(
        Guid customerId,
        int page = 1,
        int pageSize = 50,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var offset = (page - 1) * pageSize;

        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            SELECT 
                id AS Id,
                name AS Name,
                phone AS Phone,
                address AS Address,
                credit_limit AS CreditLimit,
                current_balance AS CurrentBalance,
                is_active AS IsActive,
                created_at AS CreatedAt,
                updated_at AS UpdatedAt,
                rfid_tag AS RfidTag
            FROM customers
            WHERE id = @CustomerId AND is_active = 1;

            SELECT 
                le.id AS Id,
                le.customer_id AS CustomerId,
                c.name AS CustomerName,
                c.phone AS CustomerPhone,
                le.type AS Type,
                le.amount AS Amount,
                le.balance_after AS BalanceAfter,
                le.payment_method AS PaymentMethod,
                le.particulars AS Particulars,
                le.bill_number AS BillNumber,
                le.transaction_date AS TransactionDate,
                le.created_at AS CreatedAt
            FROM customer_ledger_entries le
            INNER JOIN customers c ON le.customer_id = c.id
            WHERE le.customer_id = @CustomerId
            ORDER BY le.transaction_date DESC, le.created_at DESC
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;";

        using var multi = await conn.QueryMultipleAsync(new CommandDefinition(sql, new { CustomerId = customerId, Offset = offset, PageSize = pageSize }, cancellationToken: cancellationToken));
        var customer = await multi.ReadSingleOrDefaultAsync<CustomerDto>();
        if (customer == null) return null;

        var entries = (await multi.ReadAsync<CustomerLedgerEntryDto>()).ToList();
        return new CustomerStatementDto(customer, entries);
    }

    public async Task<CustomerLedgerEntryDto> RecordTransactionAsync(RecordTransactionRequest request, CancellationToken cancellationToken = default)
    {
        using var conn = (SqlConnection)await _db.CreateConnectionAsync(cancellationToken);
        using var tx = (SqlTransaction)await conn.BeginTransactionAsync(cancellationToken);

        try
        {
            const string lockSql = "SELECT name AS Name, phone AS Phone, current_balance AS CurrentBalance FROM customers WITH (UPDLOCK, ROWLOCK) WHERE id = @CustomerId AND is_active = 1;";
            var customer = await conn.QuerySingleOrDefaultAsync<CustomerLockRecord>(new CommandDefinition(lockSql, new { request.CustomerId }, tx, cancellationToken: cancellationToken));

            if (customer == default)
            {
                throw new KeyNotFoundException($"Customer with ID {request.CustomerId} not found or inactive.");
            }

            string customerName = customer.Name;
            string customerPhone = customer.Phone;
            decimal currentBalance = customer.CurrentBalance;

            var delta = request.Type == TransactionType.Debit ? request.Amount : -request.Amount;
            var newBalance = currentBalance + delta;
            var entryId = Guid.NewGuid();
            var now = DateTime.UtcNow;
            var txDate = request.TransactionDate ?? now;

            const string updateCustomerSql = @"
                UPDATE customers 
                SET current_balance = @NewBalance,
                    ledger_version = ledger_version + 1,
                    updated_at = @UpdatedAt
                OUTPUT INSERTED.ledger_version
                WHERE id = @CustomerId AND is_active = 1;";

            var nextSequence = await conn.ExecuteScalarAsync<long>(new CommandDefinition(updateCustomerSql, new
            {
                NewBalance = newBalance,
                UpdatedAt = now,
                request.CustomerId
            }, tx, cancellationToken: cancellationToken));

            const string insertLedgerSql = @"
                INSERT INTO customer_ledger_entries (id, customer_id, type, amount, balance_after, payment_method, particulars, bill_number, transaction_date, created_at)
                VALUES (@Id, @CustomerId, @Type, @Amount, @BalanceAfter, @PaymentMethod, @Particulars, @BillNumber, @TransactionDate, @CreatedAt);";

            await conn.ExecuteAsync(new CommandDefinition(insertLedgerSql, new
            {
                Id = entryId,
                request.CustomerId,
                Type = (int)request.Type,
                request.Amount,
                BalanceAfter = newBalance,
                PaymentMethod = (int)request.PaymentMethod,
                request.Particulars,
                request.BillNumber,
                TransactionDate = txDate,
                CreatedAt = now
            }, tx, cancellationToken: cancellationToken));

            const string insertKhataSql = @"
                INSERT INTO khata_transactions (
                    id, customer_id, entry_type, amount, signed_delta, balance_before, balance_after,
                    ledger_sequence, payment_method, reference_number, notes, created_by, created_at
                )
                VALUES (
                    @Id, @CustomerId, @EntryType, @Amount, @SignedDelta, @BalanceBefore, @BalanceAfter,
                    @LedgerSequence, @PaymentMethod, @ReferenceNumber, @Notes, @CreatedBy, @CreatedAt
                );";

            await conn.ExecuteAsync(new CommandDefinition(insertKhataSql, new
            {
                Id = entryId,
                request.CustomerId,
                EntryType = request.Type == TransactionType.Debit ? nameof(KhataEntryType.CreditSale) : nameof(KhataEntryType.PaymentReceived),
                request.Amount,
                SignedDelta = delta,
                BalanceBefore = currentBalance,
                BalanceAfter = newBalance,
                LedgerSequence = nextSequence,
                PaymentMethod = (int)request.PaymentMethod,
                ReferenceNumber = request.BillNumber,
                Notes = request.Particulars,
                CreatedBy = _currentUser.Username,
                CreatedAt = now
            }, tx, cancellationToken: cancellationToken));

            await tx.CommitAsync(cancellationToken);

            await _auditRepo.LogAsync(new CreateAuditLogRequest(
                "Customer",
                request.CustomerId.ToString(),
                "RECORD_TRANSACTION",
                JsonSerializer.Serialize(new { Type = request.Type.ToString(), Amount = request.Amount, BalanceAfter = newBalance }),
                _currentUser.Username
            ), cancellationToken);

            _reportRepo.InvalidateCache();

            return new CustomerLedgerEntryDto(
                entryId, request.CustomerId, customerName, customerPhone, request.Type, request.Amount, newBalance, request.PaymentMethod, request.Particulars, request.BillNumber, txDate, now
            );
        }
        catch
        {
            await tx.RollbackAsync(cancellationToken);
            throw;
        }
    }

    public async Task<IReadOnlyList<CustomerLedgerEntryDto>> GetRecentTransactionsAsync(int limit = 50, CancellationToken cancellationToken = default)
    {
        limit = Math.Clamp(limit, 1, 100);

        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            SELECT TOP (@Limit)
                le.id AS Id,
                le.customer_id AS CustomerId,
                c.name AS CustomerName,
                c.phone AS CustomerPhone,
                le.type AS Type,
                le.amount AS Amount,
                le.balance_after AS BalanceAfter,
                le.payment_method AS PaymentMethod,
                le.particulars AS Particulars,
                le.bill_number AS BillNumber,
                le.transaction_date AS TransactionDate,
                le.created_at AS CreatedAt
            FROM customer_ledger_entries le
            INNER JOIN customers c ON le.customer_id = c.id
            ORDER BY le.transaction_date DESC, le.created_at DESC;";

        var result = await conn.QueryAsync<CustomerLedgerEntryDto>(new CommandDefinition(sql, new { Limit = limit }, cancellationToken: cancellationToken));
        return result.ToList();
    }

    public async Task<bool> UpdateCustomerAsync(
        Guid id,
        CreateCustomerRequest request,
        DateTime? expectedUpdatedAt = null,
        CancellationToken cancellationToken = default)
    {
        var cleanRfidTag = string.IsNullOrWhiteSpace(request.RfidTag) ? null : request.RfidTag.Trim();

        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            UPDATE customers
            SET name = @Name,
                phone = @Phone,
                address = @Address,
                rfid_tag = @RfidTag,
                credit_limit = @CreditLimit,
                updated_at = @UpdatedAt
            WHERE id = @Id 
              AND is_active = 1
              AND (@ExpectedUpdatedAt IS NULL OR updated_at = @ExpectedUpdatedAt);";

        var rows = await conn.ExecuteAsync(new CommandDefinition(sql, new
        {
            Id = id,
            request.Name,
            request.Phone,
            request.Address,
            RfidTag = cleanRfidTag,
            request.CreditLimit,
            ExpectedUpdatedAt = expectedUpdatedAt,
            UpdatedAt = DateTime.UtcNow
        }, cancellationToken: cancellationToken));

        if (rows > 0)
        {
            await _auditRepo.LogAsync(new CreateAuditLogRequest(
                "Customer",
                id.ToString(),
                "UPDATE",
                JsonSerializer.Serialize(new { request.Name, request.Phone, RfidTag = cleanRfidTag, request.CreditLimit }),
                _currentUser.Username
            ), cancellationToken);

            _reportRepo.InvalidateCache();
        }

        return rows > 0;
    }

    public async Task<bool> DeleteCustomerAsync(Guid id, CancellationToken cancellationToken = default)
    {
        using var conn = await _db.CreateConnectionAsync(cancellationToken);
        const string sql = @"
            UPDATE customers 
            SET is_active = 0, 
                rfid_tag = NULL,
                phone = CASE 
                    WHEN CHARINDEX('_del_', phone) = 0 THEN CONCAT(phone, '_del_', LEFT(CAST(id AS NVARCHAR(36)), 8))
                    ELSE phone
                END,
                updated_at = SYSUTCDATETIME() 
            WHERE id = @Id AND is_active = 1;";

        var rows = await conn.ExecuteAsync(new CommandDefinition(sql, new { Id = id }, cancellationToken: cancellationToken));
        if (rows > 0)
        {
            await _auditRepo.LogAsync(new CreateAuditLogRequest(
                "Customer",
                id.ToString(),
                "DELETE",
                "Customer soft-deleted.",
                _currentUser.Username
            ), cancellationToken);

            _reportRepo.InvalidateCache();
        }

        return rows > 0;
    }
}
