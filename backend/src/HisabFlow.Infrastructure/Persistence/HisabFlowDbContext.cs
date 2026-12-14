using HisabFlow.Domain.Entities;
using HisabFlow.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace HisabFlow.Infrastructure.Persistence;

public class HisabFlowDbContext : DbContext
{
    public HisabFlowDbContext(DbContextOptions<HisabFlowDbContext> options) : base(options)
    {
    }

    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<KhataTransaction> KhataTransactions => Set<KhataTransaction>();
    public DbSet<CustomerLedgerEntry> CustomerLedgerEntries => Set<CustomerLedgerEntry>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Customer>(entity =>
        {
            entity.ToTable("customers");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.Name)
                .HasColumnName("name")
                .HasMaxLength(100)
                .IsRequired();

            entity.Property(e => e.Phone)
                .HasColumnName("phone")
                .HasMaxLength(20)
                .IsRequired();

            entity.Property(e => e.Address)
                .HasColumnName("address");

            entity.Property(e => e.RfidTag)
                .HasColumnName("rfid_tag")
                .HasMaxLength(64);

            entity.Property(e => e.CreditLimit)
                .HasColumnName("credit_limit")
                .HasPrecision(12, 2)
                .HasDefaultValue(5000.00m);

            entity.Property(e => e.CurrentBalance)
                .HasColumnName("current_balance")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.LedgerVersion)
                .HasColumnName("ledger_version")
                .HasDefaultValueSql("0")
                .IsConcurrencyToken();

            entity.Property(e => e.IsActive)
                .HasColumnName("is_active")
                .HasDefaultValue(true);

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.Property(e => e.UpdatedAt)
                .HasColumnName("updated_at")
                .IsRequired();

            entity.HasIndex(e => e.Phone)
                .IsUnique()
                .HasDatabaseName("ux_customers_phone");

            entity.HasIndex(e => e.RfidTag)
                .IsUnique()
                .HasFilter("rfid_tag IS NOT NULL")
                .HasDatabaseName("ux_customers_rfid_tag");

            entity.HasIndex(e => new { e.IsActive, e.CurrentBalance })
                .HasDatabaseName("idx_customers_active_balance");
        });

        modelBuilder.Entity<KhataTransaction>(entity =>
        {
            entity.ToTable("khata_transactions");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.CustomerId)
                .HasColumnName("customer_id")
                .IsRequired();

            entity.Property(e => e.EntryType)
                .HasColumnName("entry_type")
                .HasConversion<string>()
                .HasMaxLength(32)
                .IsRequired();

            entity.Property(e => e.Amount)
                .HasColumnName("amount")
                .HasPrecision(12, 2)
                .IsRequired();

            entity.Property(e => e.SignedDelta)
                .HasColumnName("signed_delta")
                .HasPrecision(12, 2)
                .IsRequired();

            entity.Property(e => e.BalanceBefore)
                .HasColumnName("balance_before")
                .HasPrecision(12, 2)
                .IsRequired();

            entity.Property(e => e.BalanceAfter)
                .HasColumnName("balance_after")
                .HasPrecision(12, 2)
                .IsRequired();

            entity.Property(e => e.LedgerSequence)
                .HasColumnName("ledger_sequence")
                .IsRequired();

            entity.Property(e => e.PaymentMethod)
                .HasColumnName("payment_method")
                .HasConversion<int>()
                .HasDefaultValue(PaymentMethod.Cash);

            entity.Property(e => e.ReferenceNumber)
                .HasColumnName("reference_number")
                .HasMaxLength(50);

            entity.Property(e => e.Notes)
                .HasColumnName("notes")
                .HasMaxLength(500);

            entity.Property(e => e.CreatedBy)
                .HasColumnName("created_by")
                .HasMaxLength(100)
                .HasDefaultValue("system")
                .IsRequired();

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.HasOne(e => e.Customer)
                .WithMany(c => c.KhataTransactions)
                .HasForeignKey(e => e.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasIndex(e => new { e.CustomerId, e.LedgerSequence })
                .IsUnique()
                .HasDatabaseName("ux_khata_transactions_customer_sequence");

            entity.HasIndex(e => new { e.CustomerId, e.CreatedAt })
                .HasDatabaseName("idx_khata_transactions_customer_created");

            entity.HasIndex(e => e.EntryType)
                .HasDatabaseName("idx_khata_transactions_entry_type");
        });

        modelBuilder.Entity<CustomerLedgerEntry>(entity =>
        {
            entity.ToTable("customer_ledger_entries");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.CustomerId)
                .HasColumnName("customer_id")
                .IsRequired();

            entity.Property(e => e.Type)
                .HasColumnName("type")
                .HasConversion<int>()
                .IsRequired();

            entity.Property(e => e.Amount)
                .HasColumnName("amount")
                .HasPrecision(12, 2)
                .IsRequired();

            entity.Property(e => e.BalanceAfter)
                .HasColumnName("balance_after")
                .HasPrecision(12, 2)
                .IsRequired();

            entity.Property(e => e.PaymentMethod)
                .HasColumnName("payment_method")
                .HasConversion<int>()
                .HasDefaultValue(PaymentMethod.Cash);

            entity.Property(e => e.Particulars)
                .HasColumnName("particulars");

            entity.Property(e => e.BillNumber)
                .HasColumnName("bill_number")
                .HasMaxLength(50);

            entity.Property(e => e.TransactionDate)
                .HasColumnName("transaction_date")
                .IsRequired();

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.Ignore(e => e.UpdatedAt);
        });
    }
}
