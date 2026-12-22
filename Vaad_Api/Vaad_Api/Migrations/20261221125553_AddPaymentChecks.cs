using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPaymentChecks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PaymentChecks",
                columns: table => new
                {
                    PaymentCheckID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ApartmentID = table.Column<int>(type: "int", nullable: false),
                    PaymentReference = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false),
                    CheckNumber = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    DueDate = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    ClearedDate = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PaymentChecks", x => x.PaymentCheckID);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentChecks_ApartmentID_PaymentReference",
                table: "PaymentChecks",
                columns: new[] { "ApartmentID", "PaymentReference" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentChecks_Status_DueDate",
                table: "PaymentChecks",
                columns: new[] { "Status", "DueDate" });

            // Backfill: every existing check payment becomes one check of its batch (number, amount, status as stored;
            // maturity = the paid month's date, as the alert used until now). Rows without a reference get a unique one first.
            migrationBuilder.Sql(@"
UPDATE Payments SET ReferenceNumber = CONCAT('PAY-', PaymentID) WHERE ReferenceNumber IS NULL OR ReferenceNumber = '';
INSERT INTO PaymentChecks (ApartmentID, PaymentReference, CheckNumber, Amount, DueDate, Status, ClearedDate, CreatedAt)
SELECT p.ApartmentID, p.ReferenceNumber, NULLIF(LEFT(LTRIM(RTRIM(ISNULL(p.CheckNumber, ''))), 30), ''), p.Amount,
       CAST(p.Date AS date), CASE WHEN p.CheckStatus = 'cleared' THEN 'cleared' ELSE 'pending' END,
       CASE WHEN p.CheckStatus = 'cleared' THEN p.CheckClearedDate END, ISNULL(p.CreatedAt, GETUTCDATE())
FROM Payments p
WHERE p.PaymentMethod = N'צ''ק';
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PaymentChecks");
        }
    }
}
