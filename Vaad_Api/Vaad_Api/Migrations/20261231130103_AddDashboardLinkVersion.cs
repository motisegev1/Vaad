using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDashboardLinkVersion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DashboardLinkVersion",
                table: "Buildings",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DashboardLinkVersion",
                table: "Buildings");
        }
    }
}
