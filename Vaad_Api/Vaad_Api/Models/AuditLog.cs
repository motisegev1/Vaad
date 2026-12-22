using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.Models
{
    /// <summary>
    /// One row per changed record: who changed what, when, in which building, and the field-level before/after values.
    /// Written automatically by ApplicationDbContext.SaveChanges (see ApplicationDbContext.Audit.cs) - never by controllers.
    /// </summary>
    public class AuditLog
    {
        [Key]
        public long Id { get; set; }

        /// <summary>All rows written by the same SaveChanges call share this id (used to restore a whole delete together).</summary>
        public Guid OperationId { get; set; }

        public DateTime CreatedAt { get; set; }

        /// <summary>The user who made the change (from the JWT "userId" claim); null for system / anonymous changes.</summary>
        public int? UserID { get; set; }

        /// <summary>The building the record belongs to (or the caller's selected building for global records such as users).</summary>
        public int? BuildingID { get; set; }

        /// <summary>CLR entity name, e.g. "Expense", "Users".</summary>
        [MaxLength(100)]
        public string EntityType { get; set; } = "";

        [MaxLength(50)]
        public string EntityId { get; set; } = "";

        /// <summary>A human-readable name of the record at the time of the change (full name, description, ...).</summary>
        [MaxLength(200)]
        public string? EntityTitle { get; set; }

        /// <summary>Created / Updated / Deleted / Restored (see AuditActions).</summary>
        [MaxLength(20)]
        public string Action { get; set; } = "";

        /// <summary>JSON array of { field, old, new }.</summary>
        public string? Changes { get; set; }
    }

    public static class AuditActions
    {
        public const string Created = "Created";
        public const string Updated = "Updated";
        public const string Deleted = "Deleted";
        public const string Restored = "Restored";
    }
}
