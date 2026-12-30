using System.Globalization;
using System.Linq.Expressions;
using System.Reflection;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Vaad_Api.Models;
using VaadReact.Server.Models;

namespace VaadReact.Server.Data
{
    /*
     * Soft delete + change history, applied to every SaveChanges - controllers need no changes.
     *
     * Soft delete
     *   The business tables in SoftDeleteTypes get three shadow columns: IsDeleted, DeletedAt, DeletedByUserID,
     *   and a global query filter (IsDeleted = 0). A Remove()/RemoveRange() on one of them is turned into an
     *   UPDATE that sets IsDeleted = 1, so the row stays in the DB and disappears from every query.
     *   To see deleted rows: Set<T>().IgnoreQueryFilters(). To restore: RestoreSoftDeleted(entity).
     *
     * Change history (AuditLogs)
     *   Every Created / Updated / Deleted / Restored record of those tables is written to AuditLogs with the user
     *   (JWT "userId"), the building and the field-level before/after values. Secrets (password / hash / token /
     *   verification code fields) are never logged. All rows of one SaveChanges share an OperationId.
     *   A failure to write the history never fails the business save (it is logged to the console).
     */
    public partial class ApplicationDbContext
    {
        public const string IsDeletedProperty = "IsDeleted";
        public const string DeletedAtProperty = "DeletedAt";
        public const string DeletedByProperty = "DeletedByUserID";

        /// <summary>Business tables with soft delete + change history. Technical tables keep hard deletes and are not logged.</summary>
        public static readonly Type[] SoftDeleteTypes =
        {
            typeof(Building), typeof(Apartment), typeof(Users), typeof(UserBuilding), typeof(UserApartment),
            typeof(Payment), typeof(Expense), typeof(Tasks), typeof(Supplier), typeof(ManagementCompanys),
            typeof(Announcement), typeof(VaadsMessages), typeof(BuildingPayment), typeof(Bank),
            typeof(ServiceCall), typeof(ElectricVehicleConsumption), typeof(PersonalInformation), typeof(BuildingInsurance),
            typeof(Meeting), typeof(OneTimeCollection)
        };

        private static readonly HashSet<Type> SoftDeleteTypeSet = new(SoftDeleteTypes);

        public static bool IsSoftDeletable(Type type) => SoftDeleteTypeSet.Contains(type);

        private static readonly string[] SensitiveFieldMarkers = { "Password", "Hash", "Token", "VerificationCode", "Secret", "SecurityStamp", "FailedLogin", "Lockout" };

        private static readonly string[] TitleFields =
        {
            "FullName", "Name", "Title", "Subject", "Description", "CompanyName", "SupplierName",
            "Number", "ApartmentNumber", "Address", "BankName", "Content", "Message"
        };

        private static readonly JsonSerializerOptions ChangesJson = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

        private bool _writingAudit;

        private static void ConfigureSoftDelete(ModelBuilder modelBuilder)
        {
            foreach (var type in SoftDeleteTypes)
            {
                var entity = modelBuilder.Entity(type);
                entity.Property<bool>(IsDeletedProperty);
                entity.Property<DateTime?>(DeletedAtProperty);
                entity.Property<int?>(DeletedByProperty);

                // e => !EF.Property<bool>(e, "IsDeleted")
                var e = Expression.Parameter(type, "e");
                var isDeleted = Expression.Call(typeof(EF), nameof(EF.Property), new[] { typeof(bool) }, e, Expression.Constant(IsDeletedProperty));
                entity.HasQueryFilter(Expression.Lambda(Expression.Not(isDeleted), e));
            }
        }

        // ------------------------------------------------------------------ caller

        private int? CurrentUserId => ClaimInt("userId");
        private int? CurrentBuildingId => ClaimInt("buildingId");

        private int? ClaimInt(string type) =>
            int.TryParse(_httpContextAccessor?.HttpContext?.User?.FindFirst(type)?.Value, out var v) ? v : null;

        // ------------------------------------------------------------------ public helpers

        /// <summary>Clears the soft-delete flag of an entity loaded with IgnoreQueryFilters(). Logged as "Restored" on save.</summary>
        public void RestoreSoftDeleted(object entity)
        {
            var entry = Entry(entity);
            entry.Property(IsDeletedProperty).CurrentValue = false;
            entry.Property(DeletedAtProperty).CurrentValue = null;
            entry.Property(DeletedByProperty).CurrentValue = null;
        }

        private readonly HashSet<object> _logAsRestored = new(ReferenceEqualityComparer.Instance);

        /// <summary>The next save logs this record's changes as "Restored" instead of "Updated" (undo of a removal).</summary>
        public void LogAsRestored(object entity) => _logAsRestored.Add(entity);

        public bool IsSoftDeleted(object entity) => Entry(entity).Property(IsDeletedProperty).CurrentValue is true;

        /// <summary>
        /// Used where a user is about to be created: when a soft-deleted user has the same email (or, failing that,
        /// the same real phone), that user is restored and returned instead, keeping its UserID and history.
        /// Its old building / apartment links stay deleted - the caller creates the new ones as for any existing user.
        /// </summary>
        public async Task<Users?> ReviveDeletedUserAsync(string? email, string? phone)
        {
            var deleted = Users.IgnoreQueryFilters().Where(u => EF.Property<bool>(u, IsDeletedProperty));
            Users? user = null;
            if (!string.IsNullOrWhiteSpace(email))
                user = await deleted.OrderByDescending(u => u.UserID).FirstOrDefaultAsync(u => u.Email == email);
            if (user == null && !string.IsNullOrWhiteSpace(phone) && phone != "000-0000000")
                user = await deleted.OrderByDescending(u => u.UserID).FirstOrDefaultAsync(u => u.Phone == phone);
            if (user == null) return null;

            RestoreSoftDeleted(user);
            await SaveChangesAsync();
            return user;
        }

        /// <summary>
        /// Makes requests that create a building wait for each other until the current transaction ends, so two people
        /// registering the same address at the same moment cannot both pass the "already registered" check.
        /// </summary>
        public Task LockBuildingCreationAsync() =>
            Database.ExecuteSqlRawAsync(
                "DECLARE @r int; EXEC @r = sp_getapplock @Resource = 'create-building', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 30000; " +
                "IF @r < 0 THROW 50001, 'create-building lock timeout', 1;");

        /// <summary>Loads a record by entity name + key, including soft-deleted rows. Null when unknown / not found.</summary>
        public async Task<object?> FindIncludingDeletedAsync(string entityTypeName, string id)
        {
            var entityType = Model.GetEntityTypes().FirstOrDefault(t => t.ClrType.Name == entityTypeName && IsSoftDeletable(t.ClrType));
            var keyProperty = entityType?.FindPrimaryKey()?.Properties.SingleOrDefault();
            if (entityType == null || keyProperty == null) return null;

            object keyValue;
            try { keyValue = Convert.ChangeType(id, Nullable.GetUnderlyingType(keyProperty.ClrType) ?? keyProperty.ClrType, CultureInfo.InvariantCulture); }
            catch { return null; }

            var method = typeof(ApplicationDbContext)
                .GetMethod(nameof(FindIncludingDeletedCoreAsync), BindingFlags.NonPublic | BindingFlags.Instance)!
                .MakeGenericMethod(entityType.ClrType);
            return await (Task<object?>)method.Invoke(this, new[] { keyProperty.Name, keyValue })!;
        }

        private async Task<object?> FindIncludingDeletedCoreAsync<T>(string keyName, object keyValue) where T : class
        {
            var e = Expression.Parameter(typeof(T), "e");
            var member = Expression.Property(e, keyName);
            var predicate = Expression.Lambda<Func<T, bool>>(Expression.Equal(member, Expression.Constant(keyValue, member.Type)), e);
            return await Set<T>().IgnoreQueryFilters().FirstOrDefaultAsync(predicate);
        }

        // ------------------------------------------------------------------ SaveChanges

        public override int SaveChanges(bool acceptAllChangesOnSuccess)
        {
            if (_writingAudit) return base.SaveChanges(acceptAllChangesOnSuccess);
            try
            {
                RotateSecurityStamps();
                Vaad_Api.Validation.SaveGuard.Check(ChangeTracker);
                var pending = PrepareAuditAsync(useAsync: false, CancellationToken.None).GetAwaiter().GetResult();
                var result = base.SaveChanges(acceptAllChangesOnSuccess);
                WriteAuditAsync(pending, useAsync: false, CancellationToken.None).GetAwaiter().GetResult();
                return result;
            }
            catch (Exception ex)
            {
                Vaad_Api.Validation.SaveGuard.Remember(_httpContextAccessor?.HttpContext, ex);
                throw;
            }
        }

        public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
        {
            if (_writingAudit) return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
            try
            {
                RotateSecurityStamps();
                Vaad_Api.Validation.SaveGuard.Check(ChangeTracker);
                var pending = await PrepareAuditAsync(useAsync: true, cancellationToken);
                var result = await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
                await WriteAuditAsync(pending, useAsync: true, cancellationToken);
                return result;
            }
            catch (Exception ex)
            {
                Vaad_Api.Validation.SaveGuard.Remember(_httpContextAccessor?.HttpContext, ex);
                throw;
            }
        }

        /// <summary>A new password (any code path) gets a new security stamp, which revokes the user's existing tokens.</summary>
        private void RotateSecurityStamps()
        {
            ChangeTracker.DetectChanges();
            foreach (var entry in ChangeTracker.Entries<Users>())
            {
                if (entry.State == EntityState.Added && string.IsNullOrEmpty(entry.Entity.SecurityStamp))
                {
                    entry.Entity.SecurityStamp = Vaad_Api.Services.UserSecurityStamp.NewStamp();
                }
                else if (entry.State == EntityState.Modified && entry.Property(nameof(VaadReact.Server.Models.Users.PasswordHash)).IsModified &&
                         PasswordChanged(entry))
                {
                    entry.Entity.SecurityStamp = Vaad_Api.Services.UserSecurityStamp.NewStamp();
                    entry.Entity.FailedLoginCount = 0;
                    entry.Entity.LockoutEndUtc = null;
                    Vaad_Api.Services.UserSecurityStamp.Forget(entry.Entity.UserID);
                }
            }
        }

        private bool PasswordChanged(EntityEntry<Users> entry)
        {
            var current = entry.Entity.PasswordHash;
            if (!Equals(entry.Property(nameof(VaadReact.Server.Models.Users.PasswordHash)).OriginalValue, current)) return true;
            // Update() of a detached entity marks every property modified with no real original: ask the DB.
            var stored = Users.IgnoreQueryFilters().AsNoTracking().Where(u => u.UserID == entry.Entity.UserID)
                .Select(u => u.PasswordHash).FirstOrDefault();
            return stored != null && stored != current;
        }

        private sealed class PendingAudit
        {
            public required EntityEntry Entry { get; init; }
            public required string Action { get; init; }
            public List<FieldChange> Changes { get; init; } = new();
            /// <summary>Values to read the building / title from (pre-save snapshot for deletes; filled after save otherwise).</summary>
            public Dictionary<string, object?>? Snapshot { get; set; }
        }

        private sealed record FieldChange(string field, string? old, string? @new);

        /// <summary>Turns deletes into soft deletes and collects the history rows (before the save, while originals are known).</summary>
        private async Task<List<PendingAudit>> PrepareAuditAsync(bool useAsync, CancellationToken ct)
        {
            ChangeTracker.DetectChanges();
            var pending = new List<PendingAudit>();
            var userId = CurrentUserId;
            var now = DateTime.UtcNow;

            var entries = ChangeTracker.Entries()
                .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted && IsSoftDeletable(e.Metadata.ClrType))
                .ToList();

            foreach (var entry in entries)
            {
                try
                {
                    switch (entry.State)
                    {
                        case EntityState.Deleted:
                        {
                            var dbValues = useAsync ? await entry.GetDatabaseValuesAsync(ct) : entry.GetDatabaseValues();
                            if (dbValues == null) { entry.State = EntityState.Detached; continue; } // already gone

                            // Soft delete: only the three flag columns are written.
                            entry.State = EntityState.Unchanged;
                            entry.Property(IsDeletedProperty).CurrentValue = true;
                            entry.Property(DeletedAtProperty).CurrentValue = now;
                            entry.Property(DeletedByProperty).CurrentValue = userId;

                            var snapshot = Snapshot(entry, p => dbValues[p]);
                            pending.Add(new PendingAudit
                            {
                                Entry = entry,
                                Action = AuditActions.Deleted,
                                Snapshot = snapshot,
                                Changes = LoggedProperties(entry).Select(p => new FieldChange(p, Format(snapshot[p]), null)).Where(c => c.old != null).ToList()
                            });
                            break;
                        }

                        case EntityState.Modified:
                        {
                            var flag = entry.Property(IsDeletedProperty);
                            if (flag.IsModified && flag.OriginalValue is true && flag.CurrentValue is false)
                            {
                                pending.Add(new PendingAudit { Entry = entry, Action = AuditActions.Restored });
                                continue;
                            }
                            if (flag.IsModified && flag.OriginalValue is false && flag.CurrentValue is true)
                            {
                                pending.Add(new PendingAudit { Entry = entry, Action = AuditActions.Deleted });
                                continue;
                            }

                            // Compare with the DB row: Update() of a detached entity has no real original values.
                            var dbValues = useAsync ? await entry.GetDatabaseValuesAsync(ct) : entry.GetDatabaseValues();
                            if (dbValues == null) continue;

                            var changes = new List<FieldChange>();
                            foreach (var name in LoggedProperties(entry))
                            {
                                if (!entry.Property(name).IsModified) continue;
                                var before = Format(dbValues[name]);
                                var after = Format(entry.Property(name).CurrentValue);
                                if (before != after) changes.Add(new FieldChange(name, before, after));
                            }
                            if (changes.Count > 0)
                                pending.Add(new PendingAudit { Entry = entry, Action = _logAsRestored.Remove(entry.Entity) ? AuditActions.Restored : AuditActions.Updated, Changes = changes });
                            break;
                        }

                        case EntityState.Added:
                            pending.Add(new PendingAudit { Entry = entry, Action = AuditActions.Created });
                            break;
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[Audit] prepare failed for {entry.Metadata.ClrType.Name}: {ex.Message}");
                }
            }

            return pending;
        }

        /// <summary>Writes the collected history rows (after the save, when generated keys are known).</summary>
        private async Task WriteAuditAsync(List<PendingAudit> pending, bool useAsync, CancellationToken ct)
        {
            if (pending.Count == 0) return;

            var logs = new List<AuditLog>();
            try
            {
                var operationId = Guid.NewGuid();
                var now = DateTime.UtcNow;
                var userId = CurrentUserId;
                var apartmentBuildings = new Dictionary<int, int?>();

                foreach (var p in pending)
                {
                    var values = p.Snapshot ?? Snapshot(p.Entry, name => p.Entry.Property(name).CurrentValue);
                    var changes = p.Action == AuditActions.Created
                        ? LoggedProperties(p.Entry).Select(n => new FieldChange(n, null, Format(values[n]))).Where(c => c.@new != null).ToList()
                        : p.Changes;

                    logs.Add(new AuditLog
                    {
                        OperationId = operationId,
                        CreatedAt = now,
                        UserID = userId,
                        BuildingID = await ResolveBuildingIdAsync(p.Entry.Metadata.ClrType, values, apartmentBuildings, useAsync, ct),
                        EntityType = p.Entry.Metadata.ClrType.Name,
                        EntityId = string.Join(",", p.Entry.Metadata.FindPrimaryKey()!.Properties.Select(k => Format(values[k.Name]))),
                        EntityTitle = Truncate(ResolveTitle(values), 200),
                        Action = p.Action,
                        Changes = changes.Count > 0 ? JsonSerializer.Serialize(changes, ChangesJson) : null
                    });
                }

                _writingAudit = true;
                AuditLogs.AddRange(logs);
                if (useAsync) await base.SaveChangesAsync(true, ct);
                else base.SaveChanges(true);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[Audit] write failed: {ex.Message}");
                foreach (var log in logs) Entry(log).State = EntityState.Detached;
            }
            finally
            {
                _writingAudit = false;
            }
        }

        private async Task<int?> ResolveBuildingIdAsync(Type type, Dictionary<string, object?> values, Dictionary<int, int?> apartmentBuildings, bool useAsync, CancellationToken ct)
        {
            foreach (var name in new[] { "BuildingID", "BuildingId" })
                if (values.TryGetValue(name, out var v) && v is int id && id > 0) return id;

            // Records without a building column: payments belong to an apartment.
            if (values.TryGetValue("ApartmentID", out var a) && a is int apartmentId && apartmentId > 0)
            {
                if (!apartmentBuildings.TryGetValue(apartmentId, out var buildingId))
                {
                    var query = Apartments.IgnoreQueryFilters().Where(x => x.ApartmentID == apartmentId).Select(x => (int?)x.BuildingID);
                    buildingId = useAsync ? await query.FirstOrDefaultAsync(ct) : query.FirstOrDefault();
                    apartmentBuildings[apartmentId] = buildingId;
                }
                if (buildingId != null) return buildingId;
            }

            // Global records (users, suppliers): the building the caller is working in.
            return CurrentBuildingId;
        }

        private static string? ResolveTitle(Dictionary<string, object?> values)
        {
            foreach (var name in TitleFields)
                if (values.TryGetValue(name, out var v) && v is string s && !string.IsNullOrWhiteSpace(s)) return s.Trim();
            if (values.TryGetValue("PaymentMonth", out var m) && values.TryGetValue("PaymentYear", out var y)) return $"{m}/{y}";
            return null;
        }

        private static Dictionary<string, object?> Snapshot(EntityEntry entry, Func<string, object?> read) =>
            entry.Metadata.GetProperties().ToDictionary(p => p.Name, p => read(p.Name));

        /// <summary>Scalar properties shown in the history: no soft-delete flags, no secrets.</summary>
        private static IEnumerable<string> LoggedProperties(EntityEntry entry) =>
            entry.Metadata.GetProperties()
                .Where(p => !p.IsShadowProperty())
                .Select(p => p.Name)
                .Where(n => !SensitiveFieldMarkers.Any(m => n.Contains(m, StringComparison.OrdinalIgnoreCase)));

        private static string? Format(object? value) => value switch
        {
            null => null,
            string s => s.Length == 0 ? null : Truncate(s, 500),
            DateTime d => d.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
            DateTimeOffset d => d.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
            bool b => b ? "true" : "false",
            IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
            _ => Truncate(value.ToString() ?? "", 500)
        };

        private static string? Truncate(string? s, int max) => s == null || s.Length <= max ? s : s[..max];
    }
}
