using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddServiceCalls : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ServiceCalls",
                columns: table => new
                {
                    ServiceCallID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    BuildingID = table.Column<int>(type: "int", nullable: false),
                    ApartmentID = table.Column<int>(type: "int", nullable: false),
                    UserID = table.Column<int>(type: "int", nullable: false),
                    Category = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    Urgency = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ClosedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceCalls", x => x.ServiceCallID);
                    table.ForeignKey(
                        name: "FK_ServiceCalls_Apartments_ApartmentID",
                        column: x => x.ApartmentID,
                        principalTable: "Apartments",
                        principalColumn: "ApartmentID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ServiceCalls_Buildings_BuildingID",
                        column: x => x.BuildingID,
                        principalTable: "Buildings",
                        principalColumn: "BuildingID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ServiceCalls_Users_UserID",
                        column: x => x.UserID,
                        principalTable: "Users",
                        principalColumn: "UserID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ServiceCallReplies",
                columns: table => new
                {
                    ServiceCallReplyID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ServiceCallID = table.Column<int>(type: "int", nullable: false),
                    AuthorUserID = table.Column<int>(type: "int", nullable: false),
                    IsFromVaad = table.Column<bool>(type: "bit", nullable: false),
                    Text = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceCallReplies", x => x.ServiceCallReplyID);
                    table.ForeignKey(
                        name: "FK_ServiceCallReplies_ServiceCalls_ServiceCallID",
                        column: x => x.ServiceCallID,
                        principalTable: "ServiceCalls",
                        principalColumn: "ServiceCallID",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ServiceCallReplies_Users_AuthorUserID",
                        column: x => x.AuthorUserID,
                        principalTable: "Users",
                        principalColumn: "UserID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceCallReplies_AuthorUserID",
                table: "ServiceCallReplies",
                column: "AuthorUserID");

            migrationBuilder.CreateIndex(
                name: "IX_ServiceCallReplies_ServiceCallID",
                table: "ServiceCallReplies",
                column: "ServiceCallID");

            migrationBuilder.CreateIndex(
                name: "IX_ServiceCalls_ApartmentID_CreatedAt",
                table: "ServiceCalls",
                columns: new[] { "ApartmentID", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceCalls_BuildingID_Status",
                table: "ServiceCalls",
                columns: new[] { "BuildingID", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceCalls_UserID",
                table: "ServiceCalls",
                column: "UserID");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ServiceCallReplies");

            migrationBuilder.DropTable(
                name: "ServiceCalls");
        }
    }
}
