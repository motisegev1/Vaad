using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddBuildingIDToElectricVehicleConsumption : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "BuildingID",
                table: "ElectricVehicleConsumptions",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_ElectricVehicleConsumptions_BuildingID",
                table: "ElectricVehicleConsumptions",
                column: "BuildingID");

            migrationBuilder.AddForeignKey(
                name: "FK_ElectricVehicleConsumptions_Buildings_BuildingID",
                table: "ElectricVehicleConsumptions",
                column: "BuildingID",
                principalTable: "Buildings",
                principalColumn: "BuildingID",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ElectricVehicleConsumptions_Buildings_BuildingID",
                table: "ElectricVehicleConsumptions");

            migrationBuilder.DropIndex(
                name: "IX_ElectricVehicleConsumptions_BuildingID",
                table: "ElectricVehicleConsumptions");

            migrationBuilder.DropColumn(
                name: "BuildingID",
                table: "ElectricVehicleConsumptions");
        }
    }
}
