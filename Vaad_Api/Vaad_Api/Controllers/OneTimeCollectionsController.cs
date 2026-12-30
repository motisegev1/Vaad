using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using Vaad_Api.Validation;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// One-time (special) collections: "תשלומים חד־פעמיים". Admins and active managers / vaad members of the building.
    ///   GET    api/OneTimeCollections/building/{buildingId} - collections, a row for each charge with its payments, apartments
    ///   POST   api/OneTimeCollections                       - new collection, with a charge for each chosen apartment
    ///   PUT    api/OneTimeCollections/{id}                  - title, description, due date
    ///   DELETE api/OneTimeCollections/{id}                  - only while nothing was paid (soft delete)
    /// A payment of a charge is recorded with api/payment/addVaadPayment + oneTimeChargeId, so it gets the same
    /// receipt, e-mail and checks as every other payment.
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class OneTimeCollectionsController : ControllerBase
    {
        private const int MaxTitle = 100;
        private const int MaxDescription = 500;

        private readonly ApplicationDbContext _context;
        private readonly IBuildingAccess _access;
        private readonly ILogger<OneTimeCollectionsController> _logger;

        public OneTimeCollectionsController(ApplicationDbContext context, IBuildingAccess access, ILogger<OneTimeCollectionsController> logger)
        {
            _context = context;
            _access = access;
            _logger = logger;
        }

        /// <summary>The charge's open balance (never below 0), without the given payment.</summary>
        internal static async Task<decimal> BalanceAsync(ApplicationDbContext context, OneTimeCharge charge, int exceptPaymentId = 0)
        {
            var paid = await context.Payments
                .Where(p => p.OneTimeChargeID == charge.OneTimeChargeID && p.PaymentID != exceptPaymentId)
                .SumAsync(p => (decimal?)p.Amount) ?? 0;
            return Math.Max(0, charge.Amount - paid);
        }

        [HttpGet("building/{buildingId:int}")]
        public async Task<IActionResult> GetForBuilding(int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();
            try
            {
                var collections = await _context.OneTimeCollections.AsNoTracking()
                    .Where(c => c.BuildingID == buildingId)
                    .OrderByDescending(c => c.DueDate).ThenByDescending(c => c.OneTimeCollectionID)
                    .ToListAsync();
                var charges = await _context.OneTimeCharges.AsNoTracking()
                    .Where(c => c.Collection.BuildingID == buildingId)
                    .ToListAsync();
                var apartments = await _context.Apartments.AsNoTracking()
                    .Where(a => a.BuildingID == buildingId)
                    .Select(a => new { a.ApartmentID, a.Number, a.Floor })
                    .ToListAsync();

                // Who lives in each apartment: the renter when there is one, else the owner
                var residents = (await _context.UserApartments.AsNoTracking()
                        .Where(ua => ua.IsActive && ua.ApartmentID != null && ua.Apartment.BuildingID == buildingId)
                        .Select(ua => new { ApartmentID = ua.ApartmentID!.Value, ua.UserApartmentID, ua.RelationshipType, ua.UserID, ua.User.FullName, ua.User.Email, ua.User.Phone })
                        .ToListAsync())
                    .GroupBy(r => r.ApartmentID)
                    .ToDictionary(g => g.Key, g => g.OrderBy(r => r.RelationshipType == "שוכר" ? 0 : 1).ThenBy(r => r.UserApartmentID).First());

                var payments = await _context.Payments.AsNoTracking()
                    .Where(p => p.Apartment.BuildingID == buildingId && (p.OneTimeChargeID != null || p.PaymentType.Contains(PaymentController.OneTimeType)))
                    .OrderBy(p => p.CreatedAt).ThenBy(p => p.PaymentID)
                    .ToListAsync();
                var checksByBatch = (await _context.PaymentChecks.AsNoTracking()
                        .Where(c => _context.Apartments.Any(a => a.ApartmentID == c.ApartmentID && a.BuildingID == buildingId))
                        .OrderBy(c => c.DueDate).ThenBy(c => c.PaymentCheckID)
                        .ToListAsync())
                    .ToLookup(c => (c.ApartmentID, c.PaymentReference));

                var apartmentById = apartments.ToDictionary(a => a.ApartmentID);
                var collectionById = collections.ToDictionary(c => c.OneTimeCollectionID);
                var shownCharges = charges.Where(c => apartmentById.ContainsKey(c.ApartmentID) && collectionById.ContainsKey(c.OneTimeCollectionID)).ToList();
                var chargeIds = shownCharges.Select(c => c.OneTimeChargeID).ToHashSet();
                var paymentsByCharge = payments.Where(p => p.OneTimeChargeID is int id && chargeIds.Contains(id)).ToLookup(p => p.OneTimeChargeID!.Value);

                var receiptUpdates = await ReceiptUpdates.ForBuildingAsync(_context, buildingId);

                object PaymentView(Payment p) => new
                {
                    paymentID = p.PaymentID,
                    p.Date,
                    p.Amount,
                    p.PaymentMethod,
                    p.CheckNumber,
                    p.CheckStatus,
                    p.PaymentType,
                    p.AdditionalDetails,
                    p.ReferenceNumber,
                    p.TenantName,
                    p.TenantEmail,
                    ApartmentNumber = apartmentById.TryGetValue(p.ApartmentID, out var a) ? a.Number : "",
                    p.EmailFilePath,
                    p.EmailSentAt,
                    p.CreatedAt,
                    ReceiptUpdatedAt = receiptUpdates.TryGetValue(p.PaymentID, out var updatedAt) ? updatedAt : (DateTime?)null,
                    p.PaymentYear,
                    p.PaymentMonth,
                    Checks = p.PaymentMethod == PaymentController.CheckMethod
                        ? checksByBatch[(p.ApartmentID, p.ReferenceNumber)].Select(PaymentController.CheckDto).ToList()
                        : new List<object>()
                };

                object Row(int apartmentId, string key, OneTimeCharge? charge, OneTimeCollection? collection, List<Payment> paid)
                {
                    var apartment = apartmentById[apartmentId];
                    residents.TryGetValue(apartmentId, out var resident);
                    var total = paid.Sum(p => p.Amount);
                    var last = paid.LastOrDefault();
                    // A payment without a charge (recorded before the collections, or imported) shows who paid it
                    var recorded = charge == null && !string.IsNullOrWhiteSpace(last?.TenantName);
                    return new
                    {
                        Key = key,
                        ChargeId = charge?.OneTimeChargeID,
                        CollectionId = collection?.OneTimeCollectionID,
                        Purpose = collection?.Title ?? last?.AdditionalDetails?.Trim() ?? "",
                        DueDate = collection?.DueDate,
                        ApartmentId = apartmentId,
                        ApartmentNumber = apartment.Number,
                        apartment.Floor,
                        TenantId = resident?.UserID,
                        TenantName = recorded ? last!.TenantName : resident?.FullName ?? last?.TenantName ?? "",
                        Phone = resident?.Phone ?? "",
                        Email = recorded ? last!.TenantEmail ?? "" : resident?.Email ?? "",
                        Amount = charge?.Amount ?? total,
                        Paid = total,
                        Payments = paid.Select(PaymentView).ToList()
                    };
                }

                var rows = shownCharges
                    .Select(c => Row(c.ApartmentID, $"c{c.OneTimeChargeID}", c, collectionById[c.OneTimeCollectionID], paymentsByCharge[c.OneTimeChargeID].ToList()))
                    .Concat(payments
                        .Where(p => (p.OneTimeChargeID == null || !chargeIds.Contains(p.OneTimeChargeID.Value)) && apartmentById.ContainsKey(p.ApartmentID))
                        .Select(p => Row(p.ApartmentID, $"p{p.PaymentID}", null, null, new List<Payment> { p })))
                    .ToList();

                return Ok(new
                {
                    success = true,
                    data = new
                    {
                        collections = collections.Select(c => new { id = c.OneTimeCollectionID, c.Title, c.Description, c.DueDate, c.CreatedAt }),
                        rows,
                        apartments = apartments.Select(a => new
                        {
                            a.ApartmentID,
                            a.Number,
                            a.Floor,
                            TenantName = residents.TryGetValue(a.ApartmentID, out var r) ? r.FullName : ""
                        })
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error loading one-time collections of building {BuildingId}", buildingId);
                return StatusCode(500, new { success = false, message = "שגיאה בטעינת התשלומים החד־פעמיים" });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] OneTimeCollectionRequest request)
        {
            if (request == null) return Invalid("לא התקבלו נתונים");
            if (!await _access.CanManageAsync(User, request.BuildingId)) return _access.Forbidden();
            if (DetailsError(request) is string error) return Invalid(error);
            if (InputRules.Amount(request.Amount) is string amountError) return Invalid(amountError);

            var title = request.Title!.Trim();
            if (await TitleTakenAsync(request.BuildingId, title)) return Invalid("כבר קיימת גבייה עם מטרת תשלום זו");

            var apartmentIds = await _context.Apartments.Where(a => a.BuildingID == request.BuildingId).Select(a => a.ApartmentID).ToListAsync();
            if (apartmentIds.Count == 0) return Invalid("אין דירות בבניין. יש להוסיף דירות לפני פתיחת גבייה");
            if (request.ApartmentIds != null)
            {
                var chosen = request.ApartmentIds.Distinct().ToList();
                if (chosen.Count == 0) return Invalid("יש לבחור לפחות דירה אחת");
                if (chosen.Except(apartmentIds).Any()) return Invalid("אחת הדירות שנבחרו אינה שייכת לבניין");
                apartmentIds = chosen;
            }

            var collection = new OneTimeCollection
            {
                BuildingID = request.BuildingId,
                Title = title,
                Description = Clean(request.Description),
                DueDate = request.DueDate!.Value.Date,
                CreatedAt = DateTime.UtcNow,
                CreatedByUserID = _access.UserId(User),
                Charges = apartmentIds.Select(id => new OneTimeCharge { ApartmentID = id, Amount = Math.Round(request.Amount, 2) }).ToList()
            };
            _context.OneTimeCollections.Add(collection);
            await _context.SaveChangesAsync();

            return Ok(new { success = true, message = "הגבייה נוספה בהצלחה", data = new { id = collection.OneTimeCollectionID, charges = collection.Charges.Count } });
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] OneTimeCollectionRequest request)
        {
            var collection = await _context.OneTimeCollections.FirstOrDefaultAsync(c => c.OneTimeCollectionID == id);
            if (collection == null) return NotFound(new { success = false, message = "הגבייה לא נמצאה" });
            if (!await _access.CanManageAsync(User, collection.BuildingID)) return _access.Forbidden();
            if (request == null) return Invalid("לא התקבלו נתונים");
            if (DetailsError(request) is string error) return Invalid(error);

            var title = request.Title!.Trim();
            if (await TitleTakenAsync(collection.BuildingID, title, id)) return Invalid("כבר קיימת גבייה עם מטרת תשלום זו");

            if (await ChangeChargesAsync(collection, request) is string chargesError) return Invalid(chargesError);

            collection.Title = title;
            collection.Description = Clean(request.Description);
            collection.DueDate = request.DueDate!.Value.Date;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "הגבייה עודכנה בהצלחה" });
        }

        /// <summary>Adds and removes the charges of the apartments in the request and sets their amount (not saved yet). Returns what is wrong, or null.</summary>
        private async Task<string?> ChangeChargesAsync(OneTimeCollection collection, OneTimeCollectionRequest request)
        {
            var add = (request.AddApartmentIds ?? new()).ToHashSet();
            var remove = (request.RemoveApartmentIds ?? new()).ToHashSet();
            if (add.Overlaps(remove)) return "אי אפשר להוסיף ולהסיר את אותה דירה";

            var buildingApartments = (await _context.Apartments.Where(a => a.BuildingID == collection.BuildingID).Select(a => a.ApartmentID).ToListAsync()).ToHashSet();
            if (!add.IsSubsetOf(buildingApartments)) return "אחת הדירות שנבחרו אינה שייכת לבניין";

            var charges = await _context.OneTimeCharges.Where(c => c.OneTimeCollectionID == collection.OneTimeCollectionID).ToListAsync();
            // Every charge of a collection has the same amount
            var oldAmount = charges.FirstOrDefault()?.Amount ?? 0;
            var amount = request.Amount == 0 ? oldAmount : Math.Round(request.Amount, 2);
            if (add.Count == 0 && remove.Count == 0 && amount == oldAmount) return null;
            if (InputRules.Amount(amount) is string amountError) return amountError;

            var removed = charges.Where(c => remove.Contains(c.ApartmentID)).ToList();
            var removedIds = removed.Select(c => c.OneTimeChargeID).ToList();
            if (await _context.Payments.AnyAsync(p => p.OneTimeChargeID != null && removedIds.Contains(p.OneTimeChargeID.Value)))
                return "אי אפשר להסיר דירה שכבר נרשם לה תשלום. יש לבטל קודם את התשלום";

            // At least one apartment that is still in the building
            var left = charges.Except(removed).Select(c => c.ApartmentID).Concat(add).Count(buildingApartments.Contains);
            if (left == 0) return "יש להשאיר לפחות דירה אחת בגבייה";

            // Cancelled payments keep their row in the DB (soft delete) and would block the delete of their charge
            var cancelled = await _context.Payments.IgnoreQueryFilters()
                .Where(p => p.OneTimeChargeID != null && removedIds.Contains(p.OneTimeChargeID.Value)).ToListAsync();
            foreach (var payment in cancelled) payment.OneTimeChargeID = null;

            if (amount != oldAmount)
            {
                var kept = charges.Except(removed).ToList();
                var keptIds = kept.Select(c => c.OneTimeChargeID).ToList();
                var paid = await _context.Payments.Where(p => p.OneTimeChargeID != null && keptIds.Contains(p.OneTimeChargeID.Value))
                    .GroupBy(p => p.OneTimeChargeID).Select(g => g.Sum(p => p.Amount)).ToListAsync();
                if (paid.Count > 0 && paid.Max() > amount) return $"הסכום נמוך ממה שכבר שולם על ידי אחת הדירות (₪{paid.Max():#,0.##})";
                foreach (var charge in kept) charge.Amount = amount;
            }

            _context.OneTimeCharges.RemoveRange(removed);
            var charged = charges.Select(c => c.ApartmentID).ToHashSet();
            _context.OneTimeCharges.AddRange(add.Where(id => !charged.Contains(id))
                .Select(id => new OneTimeCharge { OneTimeCollectionID = collection.OneTimeCollectionID, ApartmentID = id, Amount = amount }));
            return null;
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id)
        {
            var collection = await _context.OneTimeCollections.FirstOrDefaultAsync(c => c.OneTimeCollectionID == id);
            if (collection == null) return NotFound(new { success = false, message = "הגבייה לא נמצאה" });
            if (!await _access.CanManageAsync(User, collection.BuildingID)) return _access.Forbidden();

            var hasPayments = await _context.Payments.AnyAsync(p => p.OneTimeChargeID != null &&
                _context.OneTimeCharges.Any(c => c.OneTimeChargeID == p.OneTimeChargeID && c.OneTimeCollectionID == id));
            if (hasPayments) return Invalid("אי אפשר למחוק גבייה שכבר נרשמו בה תשלומים. יש לבטל קודם את התשלומים");

            _context.OneTimeCollections.Remove(collection);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "הגבייה נמחקה" });
        }

        private BadRequestObjectResult Invalid(string message) => BadRequest(new { success = false, message });

        private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

        private Task<bool> TitleTakenAsync(int buildingId, string title, int exceptId = 0) =>
            _context.OneTimeCollections.AnyAsync(c => c.BuildingID == buildingId && c.Title == title && c.OneTimeCollectionID != exceptId);

        private static string? DetailsError(OneTimeCollectionRequest r)
        {
            if (string.IsNullOrWhiteSpace(r.Title)) return "יש להזין את מטרת התשלום";
            if (r.Title.Trim().Length > MaxTitle) return $"מטרת התשלום ארוכה מדי (עד {MaxTitle} תווים)";
            if (r.Description?.Trim().Length > MaxDescription) return $"התיאור ארוך מדי (עד {MaxDescription} תווים)";
            if (r.DueDate is not DateTime due) return "יש לבחור תאריך יעד";
            return InputRules.IsYear(due.Year) ? null : "תאריך היעד אינו תקין";
        }
    }
}
