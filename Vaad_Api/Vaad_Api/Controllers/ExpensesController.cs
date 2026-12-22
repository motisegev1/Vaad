using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class ExpensesController : Controller
    {
        public ApplicationDbContext _context;
        private readonly ILogger<ExpensesController> _logger;
        private readonly IEmailService _emailService;
        private readonly ILoggerService _loggerService;

        public ExpensesController(ApplicationDbContext context, ILogger<ExpensesController> logger, 
            IEmailService emailService, ILoggerService loggerService)
        {
            _context = context;
            _logger = logger;
            _emailService = emailService;
            _loggerService = loggerService;
        }

        private const string CheckMethod = "צ'ק";
        private const string CheckPending = "pending";
        private const string CheckCleared = "cleared";

        // Anything but "cleared" is stored as "pending" (לא נפרע)
        private static string NormalizeCheckStatus(string? status) =>
            string.Equals(status?.Trim(), CheckCleared, StringComparison.OrdinalIgnoreCase) ? CheckCleared : CheckPending;

        // Sets the status and keeps CheckClearedDate in step with it
        private static void ApplyCheckStatus(Expense expense, string? status)
        {
            var normalized = NormalizeCheckStatus(status);
            if (normalized == CheckCleared && expense.CheckStatus != CheckCleared)
                expense.CheckClearedDate = DateTime.Now;
            else if (normalized == CheckPending)
                expense.CheckClearedDate = null;
            expense.CheckStatus = normalized;
        }

        private ObjectResult NoBuildingAccess() =>
            StatusCode(403, new { success = false, message = "אין לך הרשאה לבניין זה" });

        // System admin, or an active manager / vaad member of the building
        private async Task<bool> CanManageBuildingAsync(int buildingId)
        {
            if (User.FindFirst("isAdmin")?.Value == "true") return true;
            if (!int.TryParse(User.FindFirst("userId")?.Value, out var userId)) return false;
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן"));
        }

        [HttpPost("AddMultipleCheckExpenses")]
        public async Task<IActionResult> AddMultipleCheckExpenses([FromBody] List<ExpensesCheckDTO> requests)
        {
            try
            {
                await _loggerService.LogInfoAsync("ExpensesController", "AddMultipleCheckExpenses",
                    $"Adding {requests?.Count} check expenses");

                if (requests == null || !requests.Any())
                {
                    await _loggerService.LogWarningAsync("ExpensesController", "AddMultipleCheckExpenses", "No check expenses provided");
                    return BadRequest("No check expenses provided");
                }

                foreach (var buildingId in requests.Where(r => r.BuildingID > 0).Select(r => r.BuildingID!.Value).Distinct())
                {
                    if (!await CanManageBuildingAsync(buildingId)) return NoBuildingAccess();
                }

                var createdExpenses = new List<ExpensesCheckDTO>();

                foreach (var request in requests)
                {
                    if (request.BuildingID <= 0 || string.IsNullOrWhiteSpace(request.Description) || request.CheckAmount <= 0)
                    {
                        await _loggerService.LogWarningAsync("ExpensesController", "AddMultipleCheckExpenses",
                            $"Skipping invalid check - BuildingID: {request.BuildingID}, Description: {request.Description}, CheckAmount: {request.CheckAmount}");
                        continue;
                    }

                    // Validate check-specific fields
                    if (request.PaymentMethod == "צ'ק" && (string.IsNullOrWhiteSpace(request.CheckNumber) || request.CheckAmount <= 0))
                    {
                        await _loggerService.LogWarningAsync("ExpensesController", "AddMultipleCheckExpenses",
                            "Check payment requires CheckNumber and CheckAmount");
                        continue;
                    }

                    // For check payments, use CheckMaturityDate as the expense Date and CheckAmount as Amount
                    DateTime expenseDate = request.CheckMaturityDate.HasValue ? request.CheckMaturityDate.Value : DateTime.Now;
                    decimal expenseAmount = request.CheckAmount;

                    var expense = new Expense
                    {
                        BuildingID = (int)request.BuildingID,
                        Date = expenseDate,
                        Category = request.Category ?? "תחזוקה שוטפת",
                        Description = request.Description,
                        Amount = expenseAmount,
                        PaidTo = request.PaidTo,
                        ExpenseType = request.ExpenseType,
                        PaymentMethod = request.PaymentMethod ?? "מזומן",
                        ReceiptImageURL = request.ReceiptImageURL,
                        SupplierID = request.SupplierID,
                        Vendor = request.Vendor,
                        InvoiceNumber = request.InvoiceNumber,
                        StopPermanentPayment = request.StopPermanentPayment,
                        CheckNumber = request.CheckNumber
                    };
                    ApplyCheckStatus(expense, request.CheckStatus);

                    _context.Expenses.Add(expense);
                    await _context.SaveChangesAsync();

                    createdExpenses.Add(new ExpensesCheckDTO
                    {
                        BuildingID = expense.BuildingID,
                        Category = expense.Category,
                        Description = expense.Description,
                        PaidTo = expense.PaidTo,
                        ExpenseType = expense.ExpenseType,
                        PaymentMethod = expense.PaymentMethod,
                        ReceiptImageURL = expense.ReceiptImageURL,
                        SupplierID = expense.SupplierID,
                        InvoiceNumber = expense.InvoiceNumber,
                        Vendor = expense.Vendor,
                        StopPermanentPayment = expense.StopPermanentPayment,
                        CheckNumber = expense.CheckNumber,
                        CheckMaturityDate = expense.Date,
                        CheckAmount = expense.Amount,
                        CheckStatus = expense.CheckStatus
                    });
                }

                return Ok(new {
                    success = true,
                    data = createdExpenses,
                    message = $"{createdExpenses.Count} check expenses added successfully"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error adding multiple check expenses: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        [HttpPost("AddExpenses")]
        public async Task<IActionResult> AddExpenses([FromBody] ExpensesDTO request)
        {
            try
            {
                await _loggerService.LogInfoAsync("ExpensesController", "AddExpenses",
                    $"Adding expense: Amount={request?.Amount}, Description={request?.Description}, BuildingID={request?.BuildingID}, PaymentMethod={request?.PaymentMethod}, CheckNumber={request?.CheckNumber}");

                if (request == null)
                {
                    await _loggerService.LogWarningAsync("ExpensesController", "AddExpenses", "Invalid expense data - request is null");
                    return BadRequest("Invalid expense data");
                }

                // Enhanced validation logging
                if (!request.BuildingID.HasValue || request.BuildingID <= 0)
                {
                    await _loggerService.LogWarningAsync("ExpensesController", "AddExpenses", $"Invalid BuildingID: {request.BuildingID}");
                    return BadRequest("Invalid BuildingID");
                }

                if (!await CanManageBuildingAsync(request.BuildingID.Value))
                {
                    return NoBuildingAccess();
                }

                if (string.IsNullOrWhiteSpace(request.Description))
                {
                    await _loggerService.LogWarningAsync("ExpensesController", "AddExpenses", $"Invalid Description: {request.Description}");
                    return BadRequest("Invalid Description");
                }

                if (request.Amount <= 0)
                {
                    await _loggerService.LogWarningAsync("ExpensesController", "AddExpenses", $"Invalid Amount: {request.Amount}");
                    return BadRequest("Invalid Amount");
                }

                DateTime expenseDate;
                if (request.Date.HasValue)
                {
                    expenseDate = request.Date.Value;
                }
                else
                {
                    expenseDate = DateTime.Now;
                }

                var expense = new Expense
                {
                    BuildingID = (int)request.BuildingID,
                    Date = expenseDate,
                    Category = request.Category ?? "תחזוקה שוטפת",
                    Description = request.Description,
                    Amount = request.Amount,
                    PaidTo = request.PaidTo,
                    ExpenseType = request.ExpenseType,
                    PaymentMethod = request.PaymentMethod ?? "מזומן",
                    ReceiptImageURL = request.ReceiptImageURL,
                    SupplierID = request.SupplierID,
                    Vendor = request.Vendor,
                    InvoiceNumber = request.InvoiceNumber,
                    StopPermanentPayment = request.StopPermanentPayment, // Add new field
                    CheckNumber = request.CheckNumber
                };
                ApplyCheckStatus(expense, request.CheckStatus);

                _context.Expenses.Add(expense);
                await _context.SaveChangesAsync();

                var responseDto = new ExpensesDTO
                {
                    ExpenseID = expense.ExpenseID,
                    BuildingID = expense.BuildingID,
                    Date = expense.Date,
                    Category = expense.Category,
                    Description = expense.Description,
                    Amount = expense.Amount,
                    PaidTo = expense.PaidTo,
                    ExpenseType = expense.ExpenseType,
                    PaymentMethod = expense.PaymentMethod,
                    ReceiptImageURL = expense.ReceiptImageURL,
                    SupplierID = expense.SupplierID,
                    InvoiceNumber = expense.InvoiceNumber,
                    Vendor = expense.Vendor,
                    StopPermanentPayment = expense.StopPermanentPayment, // Include in response
                    CheckNumber = expense.CheckNumber,
                    CheckStatus = expense.CheckStatus,
                    CheckClearedDate = expense.CheckClearedDate
                };

                return Ok(new { success = true, data = responseDto, message = "Expense added successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error adding expense: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        [HttpPost("UpdateExpenses")]
        public async Task<IActionResult> UpdateExpenses([FromBody] ExpensesDTO request)
        {
            try
            {
                if (request == null || request.ExpenseID == 0)
                {
                    return BadRequest("Invalid expense data or missing expense ID");
                }

                var existingExpense = await _context.Expenses.FindAsync(request.ExpenseID);
                if (existingExpense == null)
                {
                    return NotFound("Expense not found");
                }

                if (request.BuildingID <= 0 || string.IsNullOrWhiteSpace(request.Description) || request.Amount <= 0)
                {
                    return BadRequest("Missing required fields");
                }

                // Both the expense's current building and the one it is saved to
                if (!await CanManageBuildingAsync(existingExpense.BuildingID) ||
                    (request.BuildingID.HasValue && request.BuildingID.Value != existingExpense.BuildingID &&
                     !await CanManageBuildingAsync(request.BuildingID.Value)))
                {
                    return NoBuildingAccess();
                }

                // Update all expense properties including the new field
                existingExpense.BuildingID = (int)request.BuildingID;
                existingExpense.Date = DateTime.Parse(request.Date.ToString());
                existingExpense.Category = request.Category;
                existingExpense.Description = request.Description;
                existingExpense.Amount = (decimal)request.Amount;
                existingExpense.PaidTo = request.PaidTo;
                existingExpense.ExpenseType = request.ExpenseType;
                existingExpense.PaymentMethod = request.PaymentMethod;
                existingExpense.ReceiptImageURL = request.ReceiptImageURL;
                existingExpense.SupplierID = request.SupplierID;
                existingExpense.InvoiceNumber = request.InvoiceNumber;
                existingExpense.Vendor = request.Vendor;
                existingExpense.StopPermanentPayment = request.StopPermanentPayment; // Update new field
                existingExpense.CheckNumber = request.CheckNumber;
                if (request.CheckStatus != null)
                {
                    ApplyCheckStatus(existingExpense, request.CheckStatus);
                }

                _context.Entry(existingExpense).State = EntityState.Modified;
                await _context.SaveChangesAsync();

                var responseDto = new ExpensesDTO
                {
                    ExpenseID = existingExpense.ExpenseID,
                    BuildingID = existingExpense.BuildingID,
                    Date = existingExpense.Date,
                    Category = existingExpense.Category,
                    Description = existingExpense.Description,
                    Amount = existingExpense.Amount,
                    PaidTo = existingExpense.PaidTo,
                    ExpenseType = existingExpense.ExpenseType,
                    PaymentMethod = existingExpense.PaymentMethod,
                    ReceiptImageURL = existingExpense.ReceiptImageURL,
                    SupplierID = existingExpense.SupplierID,
                    InvoiceNumber = existingExpense.InvoiceNumber,
                    Vendor = existingExpense.Vendor,
                    StopPermanentPayment = existingExpense.StopPermanentPayment, // Include in response
                    CheckNumber = existingExpense.CheckNumber,
                    CheckStatus = existingExpense.CheckStatus,
                    CheckClearedDate = existingExpense.CheckClearedDate
                };

                return Ok(new { success = true, data = responseDto, message = "Expense updated successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating expense: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        [HttpPost("DeleteExpenses")]
        public async Task<IActionResult> DeleteExpenses([FromBody] ExpensesDTO request)
        {
            try
            {
                if (request == null || request.ExpenseID == 0)
                {
                    return BadRequest("Invalid request or missing expense ID");
                }

                var expenseToDelete = await _context.Expenses.FindAsync(request.ExpenseID);
                if (expenseToDelete == null)
                {
                    return NotFound("Expense not found");
                }

                if (!await CanManageBuildingAsync(expenseToDelete.BuildingID))
                {
                    return NoBuildingAccess();
                }

                _context.Expenses.Remove(expenseToDelete);
                await _context.SaveChangesAsync();

                return Ok(new { success = true, message = "Expense deleted successfully" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        [HttpGet("GetExpenses/{buildingId}")]
        public async Task<IActionResult> GetExpenses(int buildingId)
        {
            try
            {
                if (!await CanManageBuildingAsync(buildingId))
                {
                    return NoBuildingAccess();
                }

                var expenses = await _context.Expenses
                    .Where(e => e.BuildingID == buildingId)
                    .Select(e => new ExpensesDTO
                    {
                        ExpenseID = e.ExpenseID,
                        BuildingID = e.BuildingID,
                        Date = e.Date,
                        Category = e.Category,
                        Description = e.Description,
                        Amount = e.Amount,
                        PaidTo = e.PaidTo,
                        ExpenseType = e.ExpenseType,
                        PaymentMethod = e.PaymentMethod,
                        ReceiptImageURL = e.ReceiptImageURL,
                        SupplierID = e.SupplierID,
                        Vendor = e.Vendor,
                        InvoiceNumber = e.InvoiceNumber,
                        StopPermanentPayment = e.StopPermanentPayment, // Include in response
                        CheckNumber = e.CheckNumber,
                        CheckStatus = e.CheckStatus,
                        CheckClearedDate = e.CheckClearedDate
                    })
                    .OrderByDescending(e => e.Date)
                    .ToListAsync();

                return Ok(new { success = true, data = expenses });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // Checks not yet cleared (לא נפרע) for a building, by maturity date (the expense date) - oldest first
        [HttpGet("PendingChecks/{buildingId}")]
        public async Task<IActionResult> GetPendingChecks(int buildingId)
        {
            try
            {
                if (!await CanManageBuildingAsync(buildingId))
                {
                    return NoBuildingAccess();
                }

                var checks = await _context.Expenses
                    .Where(e => e.BuildingID == buildingId && e.PaymentMethod == CheckMethod && e.CheckStatus != CheckCleared)
                    .OrderBy(e => e.Date).ThenBy(e => e.ExpenseID)
                    .Select(e => new
                    {
                        expenseID = e.ExpenseID,
                        checkNumber = e.CheckNumber,
                        maturityDate = e.Date,
                        description = e.Description,
                        vendor = e.Vendor,
                        paidTo = e.PaidTo,
                        amount = e.Amount,
                        checkStatus = e.CheckStatus
                    })
                    .ToListAsync();

                return Ok(new { success = true, data = checks, count = checks.Count, totalAmount = checks.Sum(c => c.amount) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting pending checks: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        public class CheckStatusRequest
        {
            public string? Status { get; set; }
        }

        // One-click status change for a single check (body: { "status": "cleared" | "pending" })
        [HttpPatch("{expenseId:int}/CheckStatus")]
        public async Task<IActionResult> UpdateCheckStatus(int expenseId, [FromBody] CheckStatusRequest request)
        {
            try
            {
                var expense = await _context.Expenses.FindAsync(expenseId);
                if (expense == null)
                {
                    return NotFound(new { success = false, message = "ההוצאה לא נמצאה" });
                }
                if (!await CanManageBuildingAsync(expense.BuildingID))
                {
                    return NoBuildingAccess();
                }
                if (expense.PaymentMethod != CheckMethod)
                {
                    return BadRequest(new { success = false, message = "ההוצאה אינה צ'ק" });
                }

                ApplyCheckStatus(expense, request?.Status);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    data = new { expenseID = expense.ExpenseID, checkStatus = expense.CheckStatus, checkClearedDate = expense.CheckClearedDate }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating check status: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // NEW: Get recurring expenses that are due for the current month
        [HttpGet("GetRecurringExpensesDue/{buildingId}")]
        public async Task<IActionResult> GetRecurringExpensesDue(int buildingId)
        {
            try
            {
                if (!await CanManageBuildingAsync(buildingId))
                {
                    return NoBuildingAccess();
                }

                var currentDate = DateTime.Now;
                var firstDayOfMonth = new DateTime(currentDate.Year, currentDate.Month, 1);
                var lastDayOfMonth = firstDayOfMonth.AddMonths(1).AddDays(-1);

                // Step 1: Get all suppliers that have recurring expenses
                var suppliersWithRecurring = await _context.Expenses
                    .Where(e => e.BuildingID == buildingId
                            && e.ExpenseType == "קבועה"
                            && !e.StopPermanentPayment)
                    .Select(e => !string.IsNullOrEmpty(e.PaidTo) ? e.PaidTo : e.Vendor)
                    .Distinct()
                    .ToListAsync();

                var dueExpenses = new List<ExpensesDTO>();

                foreach (var supplierName in suppliersWithRecurring)
                {
                    if (string.IsNullOrEmpty(supplierName)) continue;

                    // Check if this supplier already has a payment for current month
                    var hasCurrentMonthPayment = await _context.Expenses
                        .AnyAsync(e => e.BuildingID == buildingId
                                  && (e.PaidTo == supplierName || e.Vendor == supplierName)
                                  && e.ExpenseType == "קבועה"
                                  && e.Date >= firstDayOfMonth
                                  && e.Date <= lastDayOfMonth);

                    // If no payment for current month, get the most recent expense for this supplier
                    if (!hasCurrentMonthPayment)
                    {
                        var latestExpense = await _context.Expenses
                            .Where(e => e.BuildingID == buildingId
                                    && (e.PaidTo == supplierName || e.Vendor == supplierName)
                                    && e.ExpenseType == "קבועה"
                                    && !e.StopPermanentPayment)
                            .OrderByDescending(e => e.Date)
                            .FirstOrDefaultAsync();

                        if (latestExpense != null)
                        {
                            dueExpenses.Add(new ExpensesDTO
                            {
                                ExpenseID = latestExpense.ExpenseID,
                                BuildingID = latestExpense.BuildingID,
                                Date = latestExpense.Date,
                                Category = latestExpense.Category,
                                Description = latestExpense.Description,
                                Amount = latestExpense.Amount,
                                PaidTo = latestExpense.PaidTo,
                                ExpenseType = latestExpense.ExpenseType,
                                PaymentMethod = latestExpense.PaymentMethod,
                                ReceiptImageURL = latestExpense.ReceiptImageURL,
                                SupplierID = latestExpense.SupplierID,
                                Vendor = latestExpense.Vendor,
                                InvoiceNumber = latestExpense.InvoiceNumber,
                                StopPermanentPayment = latestExpense.StopPermanentPayment
                            });
                        }
                    }
                }

                return Ok(new { success = true, data = dueExpenses });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting recurring expenses due: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // NEW: Create recurring expense for current month
        [HttpPost("CreateRecurringExpense")]
        public async Task<IActionResult> CreateRecurringExpense([FromBody] List<ExpensesDTO> expenses)
        {
            try
            {
                if (expenses == null || !expenses.Any())
                {
                    return BadRequest("No expense IDs provided");
                }

                var createdExpenses = new List<ExpensesDTO>();
                var currentDate = DateTime.Now;

                foreach (var expense in expenses)
                {
                    var originalExpense = await _context.Expenses.FirstOrDefaultAsync(x => x.ExpenseID == expense.ExpenseID);
                    if (originalExpense == null) continue;
                    if (!await CanManageBuildingAsync(originalExpense.BuildingID)) return NoBuildingAccess();

                    // Create new expense for current month
                    var newExpense = new Expense
                    {
                        BuildingID = originalExpense.BuildingID,
                        Date = expense.Date.Value.AddMonths(1), // First day of current month
                        Category = originalExpense.Category,
                        Description = originalExpense.Description,
                        Amount = originalExpense.Amount,
                        PaidTo = originalExpense.PaidTo,
                        ExpenseType = originalExpense.ExpenseType,
                        PaymentMethod = originalExpense.PaymentMethod,
                        ReceiptImageURL = originalExpense.ReceiptImageURL,
                        SupplierID = originalExpense.SupplierID,
                        Vendor = originalExpense.Vendor,
                        InvoiceNumber = expense.InvoiceNumber,
                        StopPermanentPayment = false
                    };

                    _context.Expenses.Add(newExpense);
                    await _context.SaveChangesAsync();

                    createdExpenses.Add(new ExpensesDTO
                    {
                        ExpenseID = newExpense.ExpenseID,
                        BuildingID = newExpense.BuildingID,
                        Date = newExpense.Date,
                        Category = newExpense.Category,
                        Description = newExpense.Description,
                        Amount = newExpense.Amount,
                        PaidTo = newExpense.PaidTo,
                        ExpenseType = newExpense.ExpenseType,
                        PaymentMethod = newExpense.PaymentMethod,
                        ReceiptImageURL = newExpense.ReceiptImageURL,
                        SupplierID = newExpense.SupplierID,
                        Vendor = newExpense.Vendor,
                        InvoiceNumber = newExpense.InvoiceNumber,
                        StopPermanentPayment = newExpense.StopPermanentPayment
                    });
                }

                return Ok(new
                {
                    success = true,
                    data = createdExpenses,
                    message = $"Successfully created {createdExpenses.Count} recurring expenses"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating recurring expenses: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // NEW: Stop permanent payment for an expense
        [HttpPost("StopPermanentPayment/{expenseId}")]
        public async Task<IActionResult> StopPermanentPayment(int expenseId)
        {
            try
            {
                var expense = await _context.Expenses.FindAsync(expenseId);
                if (expense == null)
                {
                    return NotFound("Expense not found");
                }

                if (!await CanManageBuildingAsync(expense.BuildingID))
                {
                    return NoBuildingAccess();
                }

                expense.StopPermanentPayment = true;
                _context.Entry(expense).State = EntityState.Modified;
                await _context.SaveChangesAsync();

                return Ok(new { success = true, message = "Permanent payment stopped successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error stopping permanent payment: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }
    }
}