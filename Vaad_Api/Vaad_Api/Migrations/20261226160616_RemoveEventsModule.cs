using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vaad_Api.Migrations
{
    /// <summary>
    /// The events module was removed from the code. The Events and EventApprovals tables are left in the database on
    /// purpose, with their rows: migrations run by themselves at startup and a dropped table cannot be brought back.
    /// </summary>
    public partial class RemoveEventsModule : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
