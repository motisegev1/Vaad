using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Mvc.ModelBinding.Metadata;

namespace Vaad_Api.Validation
{
    /// <summary>
    /// Every automatic 400 ([Required], [StringLength], text in a number field...) answers
    /// { success: false, message: "Hebrew text", errors: { field: ["Hebrew text"] } }, like the hand-written ones.
    /// </summary>
    public static class FriendlyValidation
    {
        private const int MaxMessages = 5;

        public static IMvcBuilder AddFriendlyValidation(this IMvcBuilder builder)
        {
            builder.AddJsonOptions(o => LenientJson.AddTo(o.JsonSerializerOptions));
            builder.AddMvcOptions(o =>
            {
                o.ModelMetadataDetailsProviders.Add(new HebrewValidationMessages());
                o.Filters.Add<SaveFailureResultFilter>();

                // Form, query and route values
                var m = o.ModelBindingMessageProvider;
                m.SetAttemptedValueIsInvalidAccessor((_, field) => $"{FieldNames.Get(field)}: הערך שהוזן אינו תקין");
                m.SetNonPropertyAttemptedValueIsInvalidAccessor(_ => "הערך שהוזן אינו תקין");
                m.SetValueIsInvalidAccessor(_ => "הערך שהוזן אינו תקין");
                m.SetValueMustBeANumberAccessor(field => $"{FieldNames.Get(field)}: {LenientJson.NotNumber}");
                m.SetNonPropertyValueMustBeANumberAccessor(() => LenientJson.NotNumber);
                m.SetValueMustNotBeNullAccessor(_ => "חסר ערך בשדה חובה");
                m.SetMissingBindRequiredValueAccessor(field => $"{FieldNames.Get(field)} {LenientJson.Missing}");
                m.SetMissingKeyOrValueAccessor(() => "חסר ערך בשדה חובה");
                m.SetMissingRequestBodyRequiredValueAccessor(() => "לא התקבלו נתונים לשמירה");
            });
            builder.ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = context => ToResult(context.ModelState));
            return builder;
        }

        public static ObjectResult ToResult(ModelStateDictionary modelState)
        {
            var failed = modelState.Where(e => e.Value is { Errors.Count: > 0 }).ToList();
            // Unreadable JSON also reports "the body parameter is required" - only the real cause ("$.field") is shown
            var json = failed.Where(e => e.Key.StartsWith('$')).ToList();
            if (json.Count > 0) failed = json;

            var errors = new Dictionary<string, string[]>();
            foreach (var (key, entry) in failed)
            {
                var (field, row) = FieldNames.ParsePath(key);
                errors[key.TrimStart('$', '.')] = entry!.Errors
                    .Select(e => (row is int r ? $"שורה {r} - " : "") + Describe(field, e.ErrorMessage))
                    .Distinct().ToArray();
            }

            var messages = errors.Values.SelectMany(m => m).Distinct().ToList();
            var message = messages.Count == 0 ? "הנתונים שהוזנו אינם תקינים"
                : string.Join(" · ", messages.Take(MaxMessages)) + (messages.Count > MaxMessages ? $" · ועוד {messages.Count - MaxMessages} שגיאות" : "");
            return new BadRequestObjectResult(new { success = false, message, errors });
        }

        private static string Describe(string field, string text)
        {
            text = Regex.Replace(text ?? "", @"\s*Path: .*$", "", RegexOptions.Singleline).Trim(); // added by System.Text.Json
            if (text == LenientJson.Missing) return $"{FieldNames.Get(field)} {text}";
            if (text is LenientJson.NotInteger or LenientJson.NotNumber or LenientJson.NotDate or LenientJson.NotBoolean) return $"{FieldNames.Get(field)}: {text}";
            if (Regex.IsMatch(text, @"\p{IsHebrew}")) return text;
            return FieldNames.Find(field) is string name ? $"{name}: הערך שהוזן אינו תקין" : "הנתונים שהוזנו אינם תקינים";
        }

        /// <summary>Hebrew field names and messages for data annotations that don't define their own message.</summary>
        private sealed class HebrewValidationMessages : IDisplayMetadataProvider, IValidationMetadataProvider
        {
            public void CreateDisplayMetadata(DisplayMetadataProviderContext context)
            {
                if (context.Key.MetadataKind != ModelMetadataKind.Property || context.DisplayMetadata.DisplayName != null) return;
                var name = FieldNames.Get(context.Key.Name);
                context.DisplayMetadata.DisplayName = () => name;
            }

            public void CreateValidationMetadata(ValidationMetadataProviderContext context)
            {
                foreach (var attribute in context.ValidationMetadata.ValidatorMetadata.OfType<ValidationAttribute>())
                {
                    if (attribute.ErrorMessageResourceName != null) continue;
                    if (attribute.ErrorMessage != null && Regex.IsMatch(attribute.ErrorMessage, @"\p{IsHebrew}")) continue;
                    attribute.ErrorMessage = attribute switch
                    {
                        RequiredAttribute => "{0} הוא שדה חובה",
                        StringLengthAttribute { MinimumLength: > 0 } => "{0}: יש להזין בין {2} ל-{1} תווים",
                        StringLengthAttribute => "{0}: עד {1} תווים",
                        MaxLengthAttribute => "{0}: עד {1} תווים",
                        MinLengthAttribute => "{0}: לפחות {1} תווים",
                        RangeAttribute => "{0}: יש להזין ערך בין {1} ל-{2}",
                        EmailAddressAttribute => "{0}: כתובת המייל אינה תקינה",
                        _ => "{0}: הערך שהוזן אינו תקין"
                    };
                }
            }
        }
    }
}
