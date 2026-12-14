using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HisabFlow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddKhataTransactionsLedger : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "customer_ledger_entries",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    customer_id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    type = table.Column<int>(type: "int", nullable: false),
                    amount = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    balance_after = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    payment_method = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    particulars = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    bill_number = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    transaction_date = table.Column<DateTime>(type: "datetime2", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_customer_ledger_entries", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "customers",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    phone = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    address = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    rfid_tag = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    credit_limit = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false, defaultValue: 5000.00m),
                    current_balance = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false, defaultValueSql: "0.00"),
                    ledger_version = table.Column<long>(type: "bigint", nullable: false, defaultValueSql: "0"),
                    is_active = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    created_at = table.Column<DateTime>(type: "datetime2", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_customers", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "khata_transactions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    customer_id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    entry_type = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    amount = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    signed_delta = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    balance_before = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    balance_after = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    ledger_sequence = table.Column<long>(type: "bigint", nullable: false),
                    payment_method = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    reference_number = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    created_by = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, defaultValue: "system"),
                    created_at = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_khata_transactions", x => x.id);
                    table.ForeignKey(
                        name: "FK_khata_transactions_customers_customer_id",
                        column: x => x.customer_id,
                        principalTable: "customers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "idx_customers_active_balance",
                table: "customers",
                columns: new[] { "is_active", "current_balance" });

            migrationBuilder.CreateIndex(
                name: "ux_customers_phone",
                table: "customers",
                column: "phone",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_customers_rfid_tag",
                table: "customers",
                column: "rfid_tag",
                unique: true,
                filter: "rfid_tag IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "idx_khata_transactions_customer_created",
                table: "khata_transactions",
                columns: new[] { "customer_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "idx_khata_transactions_entry_type",
                table: "khata_transactions",
                column: "entry_type");

            migrationBuilder.CreateIndex(
                name: "ux_khata_transactions_customer_sequence",
                table: "khata_transactions",
                columns: new[] { "customer_id", "ledger_sequence" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "customer_ledger_entries");

            migrationBuilder.DropTable(
                name: "khata_transactions");

            migrationBuilder.DropTable(
                name: "customers");
        }
    }
}
