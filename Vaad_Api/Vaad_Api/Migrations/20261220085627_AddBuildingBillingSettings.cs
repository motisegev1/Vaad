using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddBuildingBillingSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "BillingDay",
                table: "Buildings",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DefaultVaadMonthly",
                table: "Buildings",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastPreReminderRunDate",
                table: "Buildings",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastReminderRunDate",
                table: "Buildings",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "PaymentRemindersEnabled",
                table: "Buildings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "PreReminderDaysBefore",
                table: "Buildings",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "ReminderDaysAfter",
                table: "Buildings",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BillingDay",
                table: "Buildings");

            migrationBuilder.DropColumn(
                name: "DefaultVaadMonthly",
                table: "Buildings");

            migrationBuilder.DropColumn(
                name: "LastPreReminderRunDate",
                table: "Buildings");

            migrationBuilder.DropColumn(
                name: "LastReminderRunDate",
                table: "Buildings");

            migrationBuilder.DropColumn(
                name: "PaymentRemindersEnabled",
                table: "Buildings");

            migrationBuilder.DropColumn(
                name: "PreReminderDaysBefore",
                table: "Buildings");

            migrationBuilder.DropColumn(
                name: "ReminderDaysAfter",
                table: "Buildings");
        }
    }
}
