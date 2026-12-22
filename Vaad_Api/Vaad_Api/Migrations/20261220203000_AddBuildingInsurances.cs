using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using VaadReact.Server.Data;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <summary>
    /// building_insurances: the building + third-party insurance policy of each building (vault card + expiry alerts),
    /// with the soft delete columns (IsDeleted / DeletedAt / DeletedByUserID) shared by the business tables.
    /// Written by hand (no dotnet-ef here); ApplicationDbContextModelSnapshot was updated to match.
    /// </summary>
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261220203000_AddBuildingInsurances")]
    public partial class AddBuildingInsurances : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "building_insurances",
                columns: table => new
                {
                    id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    building_id = table.Column<int>(type: "int", nullable: false),
                    insurance_type = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, defaultValue: "ביטוח מבנה וצד ג׳"),
                    insurer_name = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    policy_number = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    start_date = table.Column<DateTime>(type: "date", nullable: true),
                    expiry_date = table.Column<DateTime>(type: "date", nullable: false),
                    reminder_days_before = table.Column<int>(type: "int", nullable: false, defaultValue: 30),
                    notes = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2", nullable: false),
                    IsDeleted = table.Column<bool>(type: "bit", nullable: false, defaultValue: false),
                    DeletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DeletedByUserID = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_building_insurances", x => x.id);
                    table.ForeignKey(
                        name: "FK_building_insurances_Buildings_building_id",
                        column: x => x.building_id,
                        principalTable: "Buildings",
                        principalColumn: "BuildingID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_building_insurances_building_id",
                table: "building_insurances",
                column: "building_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "building_insurances");
        }
    }
}
