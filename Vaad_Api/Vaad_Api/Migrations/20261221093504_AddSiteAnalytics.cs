using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSiteAnalytics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SiteVisitEvents",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    VisitorId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    SessionId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: true),
                    Type = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Path = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Value = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SiteVisitEvents", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "SiteVisitors",
                columns: table => new
                {
                    VisitorId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    FirstSeenAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    LastSeenAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    VisitCount = table.Column<int>(type: "int", nullable: false),
                    PageViews = table.Column<int>(type: "int", nullable: false),
                    MaxScroll = table.Column<int>(type: "int", nullable: false),
                    RegisterOpenedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RegisteredAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastLoginAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UserId = table.Column<int>(type: "int", nullable: true),
                    LastSessionId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: true),
                    DeviceType = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: true),
                    Browser = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    Os = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    Country = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: true),
                    City = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Language = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    FirstReferrer = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    UtmSource = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UtmMedium = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UtmCampaign = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SiteVisitors", x => x.VisitorId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SiteVisitEvents_CreatedAt",
                table: "SiteVisitEvents",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_SiteVisitEvents_VisitorId_CreatedAt",
                table: "SiteVisitEvents",
                columns: new[] { "VisitorId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_SiteVisitors_LastSeenAt",
                table: "SiteVisitors",
                column: "LastSeenAt");

            migrationBuilder.CreateIndex(
                name: "IX_SiteVisitors_UserId",
                table: "SiteVisitors",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SiteVisitEvents");

            migrationBuilder.DropTable(
                name: "SiteVisitors");
        }
    }
}
