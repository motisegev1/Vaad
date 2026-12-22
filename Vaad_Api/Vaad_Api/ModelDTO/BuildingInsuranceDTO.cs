namespace Vaad_Api.ModelDTO
{
    /// <summary>Body of PUT api/BuildingInsurance/building/{buildingId}.</summary>
    public class BuildingInsuranceUpsertDto
    {
        public string? InsuranceType { get; set; }
        public string? InsurerName { get; set; }
        public string? PolicyNumber { get; set; }
        public DateTime? StartDate { get; set; }
        public DateTime? ExpiryDate { get; set; }
        public int? ReminderDaysBefore { get; set; }
        public string? Notes { get; set; }
    }

    /// <summary>A policy as returned to the client, with the status computed for today (Israel time).</summary>
    public class BuildingInsuranceView
    {
        public int Id { get; set; }
        public int BuildingId { get; set; }
        public string InsuranceType { get; set; } = "";
        public string? InsurerName { get; set; }
        public string? PolicyNumber { get; set; }
        public DateTime? StartDate { get; set; }
        public DateTime ExpiryDate { get; set; }
        public int ReminderDaysBefore { get; set; }
        public string? Notes { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }

        /// <summary>valid | expiring | expired</summary>
        public string Status { get; set; } = "";
        /// <summary>תקין | עומד להסתיים | פג תוקף</summary>
        public string StatusLabel { get; set; } = "";
        /// <summary>Days until the expiry date (0 = ends today, negative = expired that many days ago).</summary>
        public int DaysLeft { get; set; }
        /// <summary>True when the status is expiring or expired (the dashboard banner and the bell show it).</summary>
        public bool AlertActive { get; set; }
    }

    /// <summary>One active alert for the notification bell / dashboard.</summary>
    public class BuildingAlertDto
    {
        /// <summary>Changes whenever the alert's content changes, so a changed alert shows as unread again.</summary>
        public string Key { get; set; } = "";
        /// <summary>insurance | checks | service-calls</summary>
        public string Type { get; set; } = "";
        /// <summary>error | warning | info</summary>
        public string Severity { get; set; } = "info";
        public string Title { get; set; } = "";
        public string Message { get; set; } = "";
        /// <summary>App route the alert links to.</summary>
        public string Link { get; set; } = "";
        public string LinkLabel { get; set; } = "";
        public int Count { get; set; }
        public DateTime? Date { get; set; }
        /// <summary>Insurance alert only: the policy with its status.</summary>
        public BuildingInsuranceView? Insurance { get; set; }
    }
}
