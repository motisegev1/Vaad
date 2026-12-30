using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using VaadReact.Server.Models;

namespace VaadReact.Server.Data
{
    // Soft delete + change history live in ApplicationDbContext.Audit.cs
    public partial class ApplicationDbContext : DbContext
    {
        private readonly IHttpContextAccessor? _httpContextAccessor;


        public DbSet<Announcement> Announcements { get; set; }
        public DbSet<Apartment> Apartments { get; set; }
        public DbSet<Building> Buildings { get; set; }
        public DbSet<BuildingPayment> BuildingPayments { get; set; }
        public DbSet<Expense> Expenses { get; set; }
        public DbSet<MaintenanceRequest> MaintenanceRequests { get; set; }
        public DbSet<ManagementCompanys> ManagementCompanys { get; set; }
        public DbSet<MonthlyFee> MonthlyFees { get; set; }
        public DbSet<Notification> Notifications { get; set; }
        public DbSet<Subscription> Subscriptions { get; set; }
        public DbSet<VaadMessage> VaadMessages { get; set; }
        public DbSet<VaadsMessages> VaadsMessages { get; set; }
        public DbSet<UserMessageReadStatus> UserMessageReadStatus { get; set; }
        public DbSet<VaadsMessageAnswers> VaadsMessageAnswers { get; set; }
        public DbSet<Payment> Payments { get; set; }
        public DbSet<PaymentApp> PaymentApps { get; set; }
        public DbSet<Tasks> Tasks { get; set; }
        public DbSet<Supplier> Suppliers { get; set; }
        public DbSet<Users> Users { get; set; }
        public DbSet<UserApartment> UserApartments { get; set; }
        public DbSet<UserBuilding> UserBuildings { get; set; } // Add the new junction table
        public DbSet<Citys> Citys { get; set; }
        public DbSet<Streets> Streets { get; set; }
        public DbSet<EmailVerificationCode> EmailVerificationCodes { get; set; }
        public DbSet<TempUserRegistration> TempUserRegistrations { get; set; }
        public DbSet<Issue> Issues { get; set; }
        public DbSet<PersonalInformation> PersonalInformation { get; set; }
        public DbSet<ElectricVehicleConsumption> ElectricVehicleConsumptions { get; set; }
        public DbSet<Bank> Banks { get; set; }
        public DbSet<ServiceCall> ServiceCalls { get; set; }
        public DbSet<ServiceCallReply> ServiceCallReplies { get; set; }
        public DbSet<Meeting> Meetings { get; set; }
        public DbSet<MeetingAgendaItem> MeetingAgendaItems { get; set; }
        public DbSet<MeetingApartment> MeetingApartments { get; set; }
        public DbSet<MeetingProxy> MeetingProxies { get; set; }
        public DbSet<MeetingVote> MeetingVotes { get; set; }
        public DbSet<MeetingDecision> MeetingDecisions { get; set; }
        public DbSet<AuditLog> AuditLogs { get; set; }
        public DbSet<SubscriptionMonthRequest> SubscriptionMonthRequests { get; set; }
        public DbSet<BuildingInsurance> BuildingInsurances { get; set; }
        public DbSet<PaymentCheck> PaymentChecks { get; set; }
        public DbSet<OneTimeCollection> OneTimeCollections { get; set; }
        public DbSet<OneTimeCharge> OneTimeCharges { get; set; }
        public DbSet<SiteVisitor> SiteVisitors { get; set; }
        public DbSet<SiteVisitEvent> SiteVisitEvents { get; set; }

        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options, IHttpContextAccessor? httpContextAccessor = null) : base(options)
        {
            _httpContextAccessor = httpContextAccessor;
        }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // *** FIX FOR CASCADE CONFLICTS - ADD THESE CONFIGURATIONS ***

            // Configure UserMessageReadStatus to prevent cascade conflicts
            modelBuilder.Entity<UserMessageReadStatus>()
                .HasOne(umrs => umrs.User)
                .WithMany()
                .HasForeignKey(umrs => umrs.UserID)
                .OnDelete(DeleteBehavior.NoAction);

            modelBuilder.Entity<UserMessageReadStatus>()
                .HasOne(umrs => umrs.Message)
                .WithMany()
                .HasForeignKey(umrs => umrs.MessageId)
                .OnDelete(DeleteBehavior.NoAction);

            // Add unique constraint to prevent duplicate read status
            modelBuilder.Entity<UserMessageReadStatus>()
                .HasIndex(umrs => new { umrs.UserID, umrs.MessageId })
                .IsUnique();

            // UPDATED: Fix VaadsMessageAnswers to prevent conflicts
            modelBuilder.Entity<VaadsMessageAnswers>()
                .HasOne(a => a.Message)
                .WithMany()
                .HasForeignKey(a => a.MessageID)
                .OnDelete(DeleteBehavior.NoAction); // Changed from Cascade to NoAction

            modelBuilder.Entity<VaadsMessageAnswers>()
                .HasOne(a => a.User)
                .WithMany()
                .HasForeignKey(a => a.UserID)
                .OnDelete(DeleteBehavior.NoAction);

            // *** END OF CASCADE CONFLICT FIXES ***

            // Configure many-to-many relationship between Users and Apartments
            modelBuilder.Entity<UserApartment>()
                .HasOne(ua => ua.User)
                .WithMany(u => u.UserApartments)
                .HasForeignKey(ua => ua.UserID)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<UserApartment>()
                .HasOne(ua => ua.Apartment)
                .WithMany(a => a.UserApartments)
                .HasForeignKey(ua => ua.ApartmentID)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<UserApartment>()
                .HasOne(ua => ua.Building)
                .WithMany(b => b.UserApartments)
                .HasForeignKey(ua => ua.BuildingID)
                .OnDelete(DeleteBehavior.Restrict);

            // Configure many-to-many relationship between Users and Buildings
            modelBuilder.Entity<UserBuilding>()
                .HasOne(ub => ub.User)
                .WithMany(u => u.UserBuildings)
                .HasForeignKey(ub => ub.UserID)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<UserBuilding>()
                .HasOne(ub => ub.Building)
                .WithMany(b => b.UserBuildings)
                .HasForeignKey(ub => ub.BuildingID)
                .OnDelete(DeleteBehavior.Cascade);

            // Ensure unique combination of User and Building for active relationships
            modelBuilder.Entity<UserBuilding>()
                .HasIndex(ub => new { ub.UserID, ub.BuildingID })
                .IsUnique(false); // Allow multiple relationship types between same user and building

            // Existing configurations
            modelBuilder.Entity<UserApartment>()
                .HasIndex(ua => new { ua.UserID, ua.ApartmentID, ua.RelationshipType })
                .IsUnique(false);

            modelBuilder.Entity<Apartment>()
                .HasOne(a => a.Building)
                .WithMany(b => b.Apartments)
                .HasForeignKey(a => a.BuildingID)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<Building>()
                .HasOne(b => b.ManagementCompany)
                .WithMany()
                .HasForeignKey(b => b.ManagementCompanyID)
                .OnDelete(DeleteBehavior.SetNull);

            modelBuilder.Entity<Tasks>()
                .HasOne(b => b.Building)
                .WithMany()
                .HasForeignKey(b => b.BuildingID)
                .OnDelete(DeleteBehavior.Restrict);

            // Add this configuration for ManagementCompanys
            modelBuilder.Entity<ManagementCompanys>(entity =>
            {
                entity.HasKey(e => e.ManagementCompanyID);

                entity.Property(e => e.Name)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.ContactPerson)
                    .HasMaxLength(100);

                entity.Property(e => e.Phone)
                    .HasMaxLength(20);

                entity.Property(e => e.Email)
                    .HasMaxLength(255);

                entity.Property(e => e.Address)
                    .HasMaxLength(500);

                // Configure the relationship with NO ACTION delete behavior
                entity.HasOne(e => e.Building)
                    .WithMany() // If Building has a collection of ManagementCompanys, specify it here
                    .HasForeignKey(e => e.BuildingID)
                    .OnDelete(DeleteBehavior.NoAction); // Changed from Cascade to NoAction
            });

            // PAYMENTAPP CONFIGURATION - THIS IS THE KEY FIX
            modelBuilder.Entity<PaymentApp>(entity =>
            {
                entity.HasKey(e => e.PaymentAppID);

                // Property configurations
                entity.Property(e => e.Amount)
                      .HasPrecision(10, 2);

                entity.Property(e => e.PaymentStatus)
                      .HasMaxLength(50)
                      .HasDefaultValue("Pending");

                entity.Property(e => e.PaymentMethod)
                      .HasMaxLength(100);

                entity.Property(e => e.CreatedDate)
                      .HasDefaultValueSql("GETDATE()");

                // Foreign key to Building - CASCADE DELETE
                entity.HasOne(p => p.Building)
                      .WithMany()
                      .HasForeignKey(p => p.BuildingID)
                      .OnDelete(DeleteBehavior.Cascade);

                // Foreign key to Subscription - NO ACTION (THIS PREVENTS THE CYCLE)
                entity.HasOne(p => p.Subscription)
                      .WithMany()
                      .HasForeignKey(p => p.SubscriptionID)
                      .OnDelete(DeleteBehavior.NoAction); // ← THIS IS THE CRITICAL FIX

                // Indexes for performance
                entity.HasIndex(e => e.BuildingID)
                      .HasDatabaseName("IX_PaymentApps_BuildingID");

                entity.HasIndex(e => e.SubscriptionID)
                      .HasDatabaseName("IX_PaymentApps_SubscriptionID");

                entity.HasIndex(e => e.PaymentStatus)
                      .HasDatabaseName("IX_PaymentApps_PaymentStatus");

                entity.HasIndex(e => e.PaymentDate)
                      .HasDatabaseName("IX_PaymentApps_PaymentDate");
            });

            // Configure EmailVerificationCode
            modelBuilder.Entity<EmailVerificationCode>(entity =>
            {
                entity.HasIndex(e => e.Email);
                entity.HasIndex(e => e.Code);
                entity.HasIndex(e => e.ExpiresAt);
                entity.HasIndex(e => e.Purpose);
            });

            // Ensure Users has IsEmailVerified column
            modelBuilder.Entity<Users>(entity =>
            {
                entity.Property(e => e.IsEmailVerified).HasDefaultValue(false);
            });

            modelBuilder.Entity<VaadMessage>()
                .HasOne(m => m.Building)
                .WithMany(b => b.Messages)
                .HasForeignKey(m => m.BuildingId)
                .OnDelete(DeleteBehavior.Cascade);

            // Configure ElectricVehicleConsumption
            modelBuilder.Entity<ElectricVehicleConsumption>()
                .HasOne(e => e.Building)
                .WithMany()
                .HasForeignKey(e => e.BuildingID)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<ElectricVehicleConsumption>()
                .HasOne(e => e.UserApartment)
                .WithMany()
                .HasForeignKey(e => e.ApartmentNumber)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<ElectricVehicleConsumption>()
                .HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserID)
                .OnDelete(DeleteBehavior.Restrict);

            // Configure Bank
            modelBuilder.Entity<Bank>()
                .HasOne(b => b.Building)
                .WithMany()
                .HasForeignKey(b => b.BuildingID)
                .OnDelete(DeleteBehavior.Cascade);

            // Service calls (tenant portal). Restrict deletes: history must not vanish with a user or apartment.
            modelBuilder.Entity<ServiceCall>(e =>
            {
                e.HasOne(c => c.Building).WithMany().HasForeignKey(c => c.BuildingID).OnDelete(DeleteBehavior.Restrict);
                e.HasOne(c => c.Apartment).WithMany().HasForeignKey(c => c.ApartmentID).OnDelete(DeleteBehavior.Restrict);
                e.HasOne(c => c.User).WithMany().HasForeignKey(c => c.UserID).OnDelete(DeleteBehavior.Restrict);
                e.HasIndex(c => new { c.BuildingID, c.Status });
                e.HasIndex(c => new { c.ApartmentID, c.CreatedAt });
            });

            modelBuilder.Entity<ServiceCallReply>(e =>
            {
                e.HasOne(r => r.ServiceCall).WithMany(c => c.Replies).HasForeignKey(r => r.ServiceCallID).OnDelete(DeleteBehavior.Cascade);
                e.HasOne(r => r.Author).WithMany().HasForeignKey(r => r.AuthorUserID).OnDelete(DeleteBehavior.Restrict);
                e.HasIndex(r => r.ServiceCallID);
            });

            modelBuilder.Entity<Meeting>(e =>
            {
                e.HasOne(m => m.Building).WithMany().HasForeignKey(m => m.BuildingID).OnDelete(DeleteBehavior.Restrict);
                e.Property(m => m.Summary).HasColumnType("nvarchar(max)"); // MaxLength(8000) is above nvarchar(4000)
                e.HasIndex(m => new { m.BuildingID, m.Status, m.StartsAt });
            });
            modelBuilder.Entity<MeetingAgendaItem>(e =>
                e.HasOne(i => i.Meeting).WithMany(m => m.Agenda).HasForeignKey(i => i.MeetingID).OnDelete(DeleteBehavior.Cascade));
            modelBuilder.Entity<MeetingApartment>(e =>
            {
                e.HasOne(a => a.Meeting).WithMany(m => m.Apartments).HasForeignKey(a => a.MeetingID).OnDelete(DeleteBehavior.Cascade);
                e.HasOne(a => a.Apartment).WithMany().HasForeignKey(a => a.ApartmentID).OnDelete(DeleteBehavior.Restrict);
                e.HasIndex(a => new { a.MeetingID, a.ApartmentID }).IsUnique();
            });
            modelBuilder.Entity<MeetingProxy>(e =>
            {
                e.HasOne(p => p.Meeting).WithMany(m => m.Proxies).HasForeignKey(p => p.MeetingID).OnDelete(DeleteBehavior.Cascade);
                e.HasOne(p => p.Apartment).WithMany().HasForeignKey(p => p.ApartmentID).OnDelete(DeleteBehavior.Restrict);
                e.HasOne(p => p.SignedBy).WithMany().HasForeignKey(p => p.SignedByUserID).OnDelete(DeleteBehavior.Restrict);
                e.HasOne(p => p.Holder).WithMany().HasForeignKey(p => p.HolderUserID).OnDelete(DeleteBehavior.Restrict);
                e.HasIndex(p => new { p.MeetingID, p.ApartmentID }).IsUnique().HasFilter("[RevokedAt] IS NULL");
            });
            // One vote per apartment, enforced by the database too
            modelBuilder.Entity<MeetingVote>(e =>
            {
                e.HasOne(v => v.AgendaItem).WithMany(i => i.Votes).HasForeignKey(v => v.MeetingAgendaItemID).OnDelete(DeleteBehavior.Cascade);
                e.HasOne(v => v.Apartment).WithMany().HasForeignKey(v => v.ApartmentID).OnDelete(DeleteBehavior.Restrict);
                e.HasIndex(v => new { v.MeetingAgendaItemID, v.ApartmentID }).IsUnique();
            });
            modelBuilder.Entity<MeetingDecision>(e =>
            {
                e.HasOne(d => d.Meeting).WithMany(m => m.Decisions).HasForeignKey(d => d.MeetingID).OnDelete(DeleteBehavior.Cascade);
                e.HasOne(d => d.Task).WithMany().HasForeignKey(d => d.TaskID).OnDelete(DeleteBehavior.SetNull);
            });

            modelBuilder.Entity<OneTimeCollection>(e =>
                e.HasOne(c => c.Building).WithMany().HasForeignKey(c => c.BuildingID).OnDelete(DeleteBehavior.Restrict));
            modelBuilder.Entity<OneTimeCharge>(e =>
            {
                e.HasOne(c => c.Collection).WithMany(c => c.Charges).HasForeignKey(c => c.OneTimeCollectionID).OnDelete(DeleteBehavior.Cascade);
                e.HasOne(c => c.Apartment).WithMany().HasForeignKey(c => c.ApartmentID).OnDelete(DeleteBehavior.Restrict);
            });
            modelBuilder.Entity<Payment>()
                .HasOne<OneTimeCharge>().WithMany().HasForeignKey(p => p.OneTimeChargeID).OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<SubscriptionMonthRequest>(e =>
            {
                e.HasIndex(x => new { x.BuildingId, x.Year, x.Month });
                e.HasIndex(x => new { x.Status, x.BuildingId });
            });

            modelBuilder.Entity<AuditLog>(e =>
            {
                e.HasIndex(a => new { a.BuildingID, a.CreatedAt });
                e.HasIndex(a => new { a.EntityType, a.EntityId });
                e.HasIndex(a => a.OperationId);
            });

            // Building insurance policy (snake_case table and columns; soft delete columns come from ConfigureSoftDelete)
            modelBuilder.Entity<BuildingInsurance>(e =>
            {
                e.ToTable("building_insurances");
                e.Property(x => x.Id).HasColumnName("id");
                e.Property(x => x.BuildingId).HasColumnName("building_id");
                e.Property(x => x.InsuranceType).HasColumnName("insurance_type").HasDefaultValue(BuildingInsurance.DefaultInsuranceType);
                e.Property(x => x.InsurerName).HasColumnName("insurer_name");
                e.Property(x => x.PolicyNumber).HasColumnName("policy_number");
                e.Property(x => x.StartDate).HasColumnName("start_date").HasColumnType("date");
                e.Property(x => x.ExpiryDate).HasColumnName("expiry_date").HasColumnType("date");
                e.Property(x => x.ReminderDaysBefore).HasColumnName("reminder_days_before").HasDefaultValue(BuildingInsurance.DefaultReminderDays);
                e.Property(x => x.Notes).HasColumnName("notes");
                e.Property(x => x.CreatedAt).HasColumnName("created_at");
                e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
                e.HasOne(x => x.Building).WithMany().HasForeignKey(x => x.BuildingId).OnDelete(DeleteBehavior.Restrict);
                e.HasIndex(x => x.BuildingId);
            });

            ConfigureSoftDelete(modelBuilder);
        }
    }
}