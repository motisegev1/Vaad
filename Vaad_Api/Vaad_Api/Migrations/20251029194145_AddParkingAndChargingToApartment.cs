using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddParkingAndChargingToApartment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ChargingStation",
                table: "Apartments",
                type: "bit",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ParkingNumber",
                table: "Apartments",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ChargingStation",
                table: "Apartments");

            migrationBuilder.DropColumn(
                name: "ParkingNumber",
                table: "Apartments");
        }
    }
}
