using System.ComponentModel.DataAnnotations;
using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Vaad_Api.Validation
{
    /// <summary>The data cannot be saved as sent; Message is a Hebrew text for the user.</summary>
    public sealed class DataValidationException(string message) : Exception(message);

    /*
     * Last line of defence, run by ApplicationDbContext on every SaveChanges. The controllers validate their own input
     * first; this catches what they missed, before SQL Server rejects it:
     *   - null in a text column that does not allow NULL -> "" (a field marked [Required] on the entity -> error);
     *   - text longer than its column, a number too big for its column -> DataValidationException.
     * A failure (also one that only SQL Server finds) is remembered on the request, and SaveFailureResultFilter answers
     * 400 / 409 with the reason instead of the controller's general "Internal server error".
     */
    public static class SaveGuard
    {
        private const string ItemKey = "Vaad.SaveFailure";

        public sealed record Failure(int StatusCode, string Message);

        public static void Check(ChangeTracker tracker)
        {
            var problems = new List<string>();
            foreach (var entry in tracker.Entries().Where(e => e.State is EntityState.Added or EntityState.Modified).ToList())
            {
                foreach (var property in entry.Properties)
                {
                    if (entry.State == EntityState.Modified && !property.IsModified) continue;
                    if (CheckValue(property, property.Metadata) is string problem) problems.Add(problem);
                }
            }
            if (problems.Count > 0) throw new DataValidationException(string.Join(" · ", problems.Distinct().Take(5)));
        }

        private static string? CheckValue(PropertyEntry property, IProperty column)
        {
            var name = FieldNames.Get(column.Name);
            switch (property.CurrentValue)
            {
                case null when column.ClrType == typeof(string) && !column.IsNullable && !column.IsKey() && column.ValueGenerated == ValueGenerated.Never:
                    if (column.PropertyInfo?.GetCustomAttribute<RequiredAttribute>() != null) return $"{name} הוא שדה חובה";
                    property.CurrentValue = "";
                    return null;
                case string text when column.GetMaxLength() is int max && text.Length > max:
                    return $"{name}: עד {max} תווים";
                case decimal number:
                    var digits = Math.Min(28, (column.GetPrecision() ?? 18) - (column.GetScale() ?? 2));
                    return Math.Abs(number) >= (decimal)Math.Pow(10, digits) ? $"{name}: המספר גדול מדי" : null;
                case float f when !float.IsFinite(f):
                case double d when !double.IsFinite(d):
                    return $"{name}: {LenientJson.NotNumber}";
                default:
                    return null;
            }
        }

        /// <summary>The user-facing reason of a failed save, or null when it is not about the data (server down, timeout...).</summary>
        public static Failure? Describe(Exception? exception)
        {
            for (var ex = exception; ex != null; ex = ex.InnerException)
            {
                switch (ex)
                {
                    case DataValidationException:
                        return new(400, ex.Message);
                    case DbUpdateConcurrencyException:
                        return new(409, "הרשומה השתנתה או נמחקה בינתיים. רענן את הדף ונסה שוב.");
                    case SqlException sql:
                        return sql.Number switch
                        {
                            515 => new(400, "חסר ערך באחד משדות החובה."),
                            547 => new(400, "אחד הפריטים שנבחרו אינו קיים במערכת או שכבר נמחק. רענן את הדף ונסה שוב."),
                            2601 or 2627 => new(409, "הרשומה כבר קיימת במערכת."),
                            2628 or 8152 => new(400, "אחד השדות ארוך מדי."),
                            220 or 8115 => new(400, "אחד המספרים גדול מדי."),
                            241 or 242 or 245 => new(400, "אחד הערכים שהוזנו אינו תקין."),
                            _ => null
                        };
                }
            }
            return null;
        }

        public static bool IsDuplicate(Exception ex) => ex.GetBaseException() is SqlException { Number: 2601 or 2627 };

        /// <summary>For per-row results of an import: the reason in Hebrew, never the technical exception text.</summary>
        public static string RowMessage(Exception ex) => Describe(ex)?.Message ?? "שגיאה בשמירת השורה. אנא נסה שוב.";

        public static void Remember(HttpContext? http, Exception ex)
        {
            if (http != null && Describe(ex) is Failure failure) http.Items[ItemKey] = failure;
        }

        public static Failure? Recall(HttpContext http) => http.Items[ItemKey] as Failure;

        public static ObjectResult ToResult(Failure failure) =>
            new(new { success = false, message = failure.Message }) { StatusCode = failure.StatusCode };
    }

    /// <summary>Replaces a controller's general error answer with the reason the save failed (see SaveGuard).</summary>
    public sealed class SaveFailureResultFilter : IResultFilter
    {
        public void OnResultExecuting(ResultExecutingContext context)
        {
            if (context.Result is IStatusCodeActionResult { StatusCode: >= 400 } && SaveGuard.Recall(context.HttpContext) is SaveGuard.Failure failure)
                context.Result = SaveGuard.ToResult(failure);
        }

        public void OnResultExecuted(ResultExecutedContext context) { }
    }
}
