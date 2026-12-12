using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <inheritdoc />
    public partial class AddNationalIdHashToUsers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Idempotent: safe on databases where a column was already added by hand.
            // NationalIdHash holds only a keyed hash of the ID (see NationalIdService), never the plain ID.
            migrationBuilder.Sql(@"
IF COL_LENGTH('dbo.Users', 'NationalIdHash') IS NULL
    ALTER TABLE [dbo].[Users] ADD [NationalIdHash] nvarchar(100) NULL;");

            // Payment.CreatedAt existed in the model without a migration (model drift).
            migrationBuilder.Sql(@"
IF COL_LENGTH('dbo.Payments', 'CreatedAt') IS NULL
    ALTER TABLE [dbo].[Payments] ADD [CreatedAt] datetime2 NULL;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
IF COL_LENGTH('dbo.Users', 'NationalIdHash') IS NOT NULL
    ALTER TABLE [dbo].[Users] DROP COLUMN [NationalIdHash];");
            // Payments.CreatedAt is intentionally left in place on rollback (it may predate this migration).
        }
    }
}
