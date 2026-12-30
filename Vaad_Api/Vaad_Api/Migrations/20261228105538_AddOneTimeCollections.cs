using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddOneTimeCollections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "OneTimeChargeID",
                table: "Payments",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "OneTimeCollections",
                columns: table => new
                {
                    OneTimeCollectionID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    BuildingID = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    DueDate = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserID = table.Column<int>(type: "int", nullable: true),
                    DeletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DeletedByUserID = table.Column<int>(type: "int", nullable: true),
                    IsDeleted = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OneTimeCollections", x => x.OneTimeCollectionID);
                    table.ForeignKey(
                        name: "FK_OneTimeCollections_Buildings_BuildingID",
                        column: x => x.BuildingID,
                        principalTable: "Buildings",
                        principalColumn: "BuildingID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OneTimeCharges",
                columns: table => new
                {
                    OneTimeChargeID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    OneTimeCollectionID = table.Column<int>(type: "int", nullable: false),
                    ApartmentID = table.Column<int>(type: "int", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OneTimeCharges", x => x.OneTimeChargeID);
                    table.ForeignKey(
                        name: "FK_OneTimeCharges_Apartments_ApartmentID",
                        column: x => x.ApartmentID,
                        principalTable: "Apartments",
                        principalColumn: "ApartmentID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OneTimeCharges_OneTimeCollections_OneTimeCollectionID",
                        column: x => x.OneTimeCollectionID,
                        principalTable: "OneTimeCollections",
                        principalColumn: "OneTimeCollectionID",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Payments_OneTimeChargeID",
                table: "Payments",
                column: "OneTimeChargeID");

            migrationBuilder.CreateIndex(
                name: "IX_OneTimeCharges_ApartmentID",
                table: "OneTimeCharges",
                column: "ApartmentID");

            migrationBuilder.CreateIndex(
                name: "IX_OneTimeCharges_OneTimeCollectionID_ApartmentID",
                table: "OneTimeCharges",
                columns: new[] { "OneTimeCollectionID", "ApartmentID" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OneTimeCollections_BuildingID_DueDate",
                table: "OneTimeCollections",
                columns: new[] { "BuildingID", "DueDate" });

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_OneTimeCharges_OneTimeChargeID",
                table: "Payments",
                column: "OneTimeChargeID",
                principalTable: "OneTimeCharges",
                principalColumn: "OneTimeChargeID",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Payments_OneTimeCharges_OneTimeChargeID",
                table: "Payments");

            migrationBuilder.DropTable(
                name: "OneTimeCharges");

            migrationBuilder.DropTable(
                name: "OneTimeCollections");

            migrationBuilder.DropIndex(
                name: "IX_Payments_OneTimeChargeID",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "OneTimeChargeID",
                table: "Payments");
        }
    }
}
