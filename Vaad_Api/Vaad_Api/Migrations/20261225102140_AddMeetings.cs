using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddMeetings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Meetings",
                columns: table => new
                {
                    MeetingID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    BuildingID = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    StartsAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    LocationMode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ZoomUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ReminderEnabled = table.Column<bool>(type: "bit", nullable: false),
                    ReminderSentAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    InvitedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Summary = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: true),
                    MainDecision = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    SummarySentAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedByUserID = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    EndedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DeletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DeletedByUserID = table.Column<int>(type: "int", nullable: true),
                    IsDeleted = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Meetings", x => x.MeetingID);
                    table.ForeignKey(
                        name: "FK_Meetings_Buildings_BuildingID",
                        column: x => x.BuildingID,
                        principalTable: "Buildings",
                        principalColumn: "BuildingID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MeetingAgendaItems",
                columns: table => new
                {
                    MeetingAgendaItemID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    MeetingID = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Details = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Kind = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Minutes = table.Column<int>(type: "int", nullable: true),
                    VotingOpen = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MeetingAgendaItems", x => x.MeetingAgendaItemID);
                    table.ForeignKey(
                        name: "FK_MeetingAgendaItems_Meetings_MeetingID",
                        column: x => x.MeetingID,
                        principalTable: "Meetings",
                        principalColumn: "MeetingID",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MeetingApartments",
                columns: table => new
                {
                    MeetingApartmentID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    MeetingID = table.Column<int>(type: "int", nullable: false),
                    ApartmentID = table.Column<int>(type: "int", nullable: false),
                    Rsvp = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    RsvpAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RsvpByUserID = table.Column<int>(type: "int", nullable: true),
                    Attendance = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    AttendanceAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MeetingApartments", x => x.MeetingApartmentID);
                    table.ForeignKey(
                        name: "FK_MeetingApartments_Apartments_ApartmentID",
                        column: x => x.ApartmentID,
                        principalTable: "Apartments",
                        principalColumn: "ApartmentID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MeetingApartments_Meetings_MeetingID",
                        column: x => x.MeetingID,
                        principalTable: "Meetings",
                        principalColumn: "MeetingID",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MeetingDecisions",
                columns: table => new
                {
                    MeetingDecisionID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    MeetingID = table.Column<int>(type: "int", nullable: false),
                    Description = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    TaskID = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MeetingDecisions", x => x.MeetingDecisionID);
                    table.ForeignKey(
                        name: "FK_MeetingDecisions_Meetings_MeetingID",
                        column: x => x.MeetingID,
                        principalTable: "Meetings",
                        principalColumn: "MeetingID",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_MeetingDecisions_Tasks_TaskID",
                        column: x => x.TaskID,
                        principalTable: "Tasks",
                        principalColumn: "TasksID",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "MeetingProxies",
                columns: table => new
                {
                    MeetingProxyID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    MeetingID = table.Column<int>(type: "int", nullable: false),
                    ApartmentID = table.Column<int>(type: "int", nullable: false),
                    SignedByUserID = table.Column<int>(type: "int", nullable: false),
                    HolderUserID = table.Column<int>(type: "int", nullable: false),
                    SignerName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    HolderName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Consent = table.Column<bool>(type: "bit", nullable: false),
                    SignedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RevokedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MeetingProxies", x => x.MeetingProxyID);
                    table.ForeignKey(
                        name: "FK_MeetingProxies_Apartments_ApartmentID",
                        column: x => x.ApartmentID,
                        principalTable: "Apartments",
                        principalColumn: "ApartmentID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MeetingProxies_Meetings_MeetingID",
                        column: x => x.MeetingID,
                        principalTable: "Meetings",
                        principalColumn: "MeetingID",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_MeetingProxies_Users_HolderUserID",
                        column: x => x.HolderUserID,
                        principalTable: "Users",
                        principalColumn: "UserID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MeetingProxies_Users_SignedByUserID",
                        column: x => x.SignedByUserID,
                        principalTable: "Users",
                        principalColumn: "UserID",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MeetingVotes",
                columns: table => new
                {
                    MeetingVoteID = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    MeetingAgendaItemID = table.Column<int>(type: "int", nullable: false),
                    ApartmentID = table.Column<int>(type: "int", nullable: false),
                    VotedByUserID = table.Column<int>(type: "int", nullable: false),
                    Choice = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ViaProxy = table.Column<bool>(type: "bit", nullable: false),
                    VotedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MeetingVotes", x => x.MeetingVoteID);
                    table.ForeignKey(
                        name: "FK_MeetingVotes_Apartments_ApartmentID",
                        column: x => x.ApartmentID,
                        principalTable: "Apartments",
                        principalColumn: "ApartmentID",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MeetingVotes_MeetingAgendaItems_MeetingAgendaItemID",
                        column: x => x.MeetingAgendaItemID,
                        principalTable: "MeetingAgendaItems",
                        principalColumn: "MeetingAgendaItemID",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MeetingAgendaItems_MeetingID",
                table: "MeetingAgendaItems",
                column: "MeetingID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingApartments_ApartmentID",
                table: "MeetingApartments",
                column: "ApartmentID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingApartments_MeetingID_ApartmentID",
                table: "MeetingApartments",
                columns: new[] { "MeetingID", "ApartmentID" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MeetingDecisions_MeetingID",
                table: "MeetingDecisions",
                column: "MeetingID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingDecisions_TaskID",
                table: "MeetingDecisions",
                column: "TaskID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingProxies_ApartmentID",
                table: "MeetingProxies",
                column: "ApartmentID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingProxies_HolderUserID",
                table: "MeetingProxies",
                column: "HolderUserID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingProxies_MeetingID_ApartmentID",
                table: "MeetingProxies",
                columns: new[] { "MeetingID", "ApartmentID" },
                unique: true,
                filter: "[RevokedAt] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingProxies_SignedByUserID",
                table: "MeetingProxies",
                column: "SignedByUserID");

            migrationBuilder.CreateIndex(
                name: "IX_Meetings_BuildingID_Status_StartsAt",
                table: "Meetings",
                columns: new[] { "BuildingID", "Status", "StartsAt" });

            migrationBuilder.CreateIndex(
                name: "IX_MeetingVotes_ApartmentID",
                table: "MeetingVotes",
                column: "ApartmentID");

            migrationBuilder.CreateIndex(
                name: "IX_MeetingVotes_MeetingAgendaItemID_ApartmentID",
                table: "MeetingVotes",
                columns: new[] { "MeetingAgendaItemID", "ApartmentID" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MeetingApartments");

            migrationBuilder.DropTable(
                name: "MeetingDecisions");

            migrationBuilder.DropTable(
                name: "MeetingProxies");

            migrationBuilder.DropTable(
                name: "MeetingVotes");

            migrationBuilder.DropTable(
                name: "MeetingAgendaItems");

            migrationBuilder.DropTable(
                name: "Meetings");
        }
    }
}
