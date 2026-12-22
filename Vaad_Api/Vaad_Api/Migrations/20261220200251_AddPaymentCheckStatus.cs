using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPaymentCheckStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "CheckClearedDate",
                table: "Payments",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CheckStatus",
                table: "Payments",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            // Existing check payments: months still ahead are post-dated checks -> "pending" (לא נפרע);
            // months already passed are assumed cleared, so the bell does not fill up with old history.
            migrationBuilder.Sql(@"UPDATE Payments SET CheckStatus = CASE WHEN [Date] > CAST(GETDATE() AS date) THEN 'pending' ELSE 'cleared' END WHERE PaymentMethod = N'צ''ק'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CheckClearedDate",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "CheckStatus",
                table: "Payments");
        }
    }
}
