using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSubscriptionReportPaymentMethod : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PaymentMethod",
                table: "SubscriptionMonthRequests",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "bank_transfer"); // every report before this column was a bank transfer
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PaymentMethod",
                table: "SubscriptionMonthRequests");
        }
    }
}
