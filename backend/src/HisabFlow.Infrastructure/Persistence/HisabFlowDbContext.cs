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
    public DbSet<Product> Products => Set<Product>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<Sale> Sales => Set<Sale>();
    public DbSet<SaleItem> SaleItems => Set<SaleItem>();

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

        modelBuilder.Entity<Product>(entity =>
        {
            entity.ToTable("products");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.Name)
                .HasColumnName("name")
                .HasMaxLength(200)
                .IsRequired();

            entity.Property(e => e.Category)
                .HasColumnName("category")
                .HasMaxLength(100)
                .HasDefaultValue("General")
                .IsRequired();

            entity.Property(e => e.Unit)
                .HasColumnName("unit")
                .HasMaxLength(20)
                .HasDefaultValue("pcs")
                .IsRequired();

            entity.Property(e => e.CostPrice)
                .HasColumnName("cost_price")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.SellingPrice)
                .HasColumnName("selling_price")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.StockQuantity)
                .HasColumnName("stock_quantity")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00")
                .IsConcurrencyToken();

            entity.Property(e => e.MinStockAlert)
                .HasColumnName("min_stock_alert")
                .HasPrecision(12, 2)
                .HasDefaultValue(5.00m);

            entity.Property(e => e.Barcode)
                .HasColumnName("barcode")
                .HasMaxLength(50);

            entity.Property(e => e.ImageUrl)
                .HasColumnName("image_url")
                .HasMaxLength(500);

            entity.Property(e => e.Brand)
                .HasColumnName("brand")
                .HasMaxLength(100);

            entity.Property(e => e.Description)
                .HasColumnName("description")
                .HasMaxLength(500);

            entity.Property(e => e.IsActive)
                .HasColumnName("is_active")
                .HasDefaultValue(true);

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.Property(e => e.UpdatedAt)
                .HasColumnName("updated_at")
                .IsRequired();

            entity.HasIndex(e => new { e.Barcode, e.IsActive })
                .HasFilter("barcode IS NOT NULL")
                .HasDatabaseName("idx_products_barcode_active");
        });

        modelBuilder.Entity<StockMovement>(entity =>
        {
            entity.ToTable("stock_movements");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.ProductId)
                .HasColumnName("product_id")
                .IsRequired();

            entity.Property(e => e.MovementType)
                .HasColumnName("movement_type")
                .HasMaxLength(30)
                .IsRequired();

            entity.Property(e => e.QuantityChange)
                .HasColumnName("quantity_change")
                .HasPrecision(18, 4)
                .IsRequired();

            entity.Property(e => e.StockAfter)
                .HasColumnName("stock_after")
                .HasPrecision(18, 4)
                .IsRequired();

            entity.Property(e => e.ReferenceId)
                .HasColumnName("reference_id")
                .HasMaxLength(64);

            entity.Property(e => e.Notes)
                .HasColumnName("notes")
                .HasMaxLength(256);

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.HasIndex(e => new { e.ProductId, e.CreatedAt })
                .HasDatabaseName("idx_stock_movements_product_created");
        });

        modelBuilder.Entity<Sale>(entity =>
        {
            entity.ToTable("sales");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.InvoiceNumber)
                .HasColumnName("invoice_number")
                .HasMaxLength(50)
                .IsRequired();

            entity.Property(e => e.CustomerId)
                .HasColumnName("customer_id");

            entity.Property(e => e.CustomerName)
                .HasColumnName("customer_name")
                .HasMaxLength(100);

            entity.Property(e => e.CustomerPhone)
                .HasColumnName("customer_phone")
                .HasMaxLength(20);

            entity.Property(e => e.Subtotal)
                .HasColumnName("subtotal")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.DiscountAmount)
                .HasColumnName("discount_amount")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.TaxAmount)
                .HasColumnName("tax_amount")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.TotalAmount)
                .HasColumnName("total_amount")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.PaidAmount)
                .HasColumnName("paid_amount")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.ChangeAmount)
                .HasColumnName("change_amount")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.PaymentMethod)
                .HasColumnName("payment_method")
                .HasDefaultValue(1);

            entity.Property(e => e.CashPaid)
                .HasColumnName("cash_paid")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.DigitalPaid)
                .HasColumnName("digital_paid")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.CreditPaid)
                .HasColumnName("credit_paid")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.Notes)
                .HasColumnName("notes");

            entity.Property(e => e.IsRefunded)
                .HasColumnName("is_refunded")
                .HasDefaultValueSql("0");

            entity.Property(e => e.RefundedAt)
                .HasColumnName("refunded_at");

            entity.Property(e => e.SaleDate)
                .HasColumnName("sale_date")
                .IsRequired();

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.Property(e => e.UpdatedAt)
                .HasColumnName("updated_at")
                .IsRequired();

            entity.HasMany(e => e.Items)
                .WithOne()
                .HasForeignKey(i => i.SaleId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasIndex(e => e.InvoiceNumber)
                .IsUnique()
                .HasDatabaseName("ux_sales_invoice_number");

            entity.HasIndex(e => e.SaleDate)
                .HasDatabaseName("idx_sales_date");
        });

        modelBuilder.Entity<SaleItem>(entity =>
        {
            entity.ToTable("sale_items");
            entity.HasKey(e => e.Id);

            entity.Property(e => e.Id)
                .HasColumnName("id")
                .ValueGeneratedNever();

            entity.Property(e => e.SaleId)
                .HasColumnName("sale_id")
                .IsRequired();

            entity.Property(e => e.ProductId)
                .HasColumnName("product_id")
                .IsRequired();

            entity.Property(e => e.ProductName)
                .HasColumnName("product_name")
                .HasMaxLength(200)
                .IsRequired();

            entity.Property(e => e.Unit)
                .HasColumnName("unit")
                .HasMaxLength(20)
                .IsRequired();

            entity.Property(e => e.UnitPrice)
                .HasColumnName("unit_price")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.CostPrice)
                .HasColumnName("cost_price")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.Quantity)
                .HasColumnName("quantity")
                .HasPrecision(12, 2)
                .HasDefaultValue(1.00m);

            entity.Property(e => e.DiscountAmount)
                .HasColumnName("discount_amount")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.Subtotal)
                .HasColumnName("subtotal")
                .HasPrecision(12, 2)
                .HasDefaultValueSql("0.00");

            entity.Property(e => e.CreatedAt)
                .HasColumnName("created_at")
                .IsRequired();

            entity.HasIndex(e => e.SaleId)
                .HasDatabaseName("idx_sale_items_sale");
        });
    }
}
