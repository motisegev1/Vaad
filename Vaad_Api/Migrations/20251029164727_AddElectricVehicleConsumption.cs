using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddElectricVehicleConsumption : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ElectricVehicleConsumptions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Date = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Counter = table.Column<float>(type: "real", nullable: false),
                    PowerConsumption = table.Column<float>(type: "real", nullable: false),
                    ParkingNumber = table.Column<int>(type: "int", nullable: false),
                    PhoneNumber = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    TotalPowerConsumptionPerMonth = table.Column<float>(type: "real", nullable: false),
                    TotalMoneyNeedPay = table.Column<float>(type: "real", nullable: false),
                    DateCharged = table.Column<DateTime>(type: "datetime2", nullable: true),
                    TotalMoneyPaid = table.Column<float>(type: "real", nullable: false),
                    ApartmentNumber = table.Column<int>(type: "int", nullable: false),
                    UserID = table.Column<int>(type: "int", nullable: false),
                    UserName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ElectricVehicleConsumptions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ElectricVehicleConsumptions_UserApartments_ApartmentNumber",
                        column: x => x.ApartmentNumber,
                        principalTable: "UserApartments",
                        principalColumn: "UserApartmentID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ElectricVehicleConsumptions_Users_UserID",
                        column: x => x.UserID,
                        principalTable: "Users",
                        principalColumn: "UserID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ElectricVehicleConsumptions_ApartmentNumber",
                table: "ElectricVehicleConsumptions",
                column: "ApartmentNumber");

            migrationBuilder.CreateIndex(
                name: "IX_ElectricVehicleConsumptions_UserID",
                table: "ElectricVehicleConsumptions",
                column: "UserID");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ElectricVehicleConsumptions");
        }
    }
}
