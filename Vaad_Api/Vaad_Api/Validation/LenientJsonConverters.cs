using System.Buffers;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Vaad_Api.Validation
{
    /*
     * What browsers really send for form values:
     *   - an empty input is "" - read as null for int? / decimal? / DateTime? / bool? (was: 400 for the whole request);
     *   - a number typed into a text input is "12" or " 12 " - read as 12;
     *   - a number sent for a text field (house number 12) - read as "12".
     * Anything that is not a number / date is rejected with a Hebrew message (never guessed, never stored as 0).
     * Output is written exactly as System.Text.Json writes it by default.
     */
    public static class LenientJson
    {
        public const string NotInteger = "יש להזין מספר שלם בלבד";
        public const string NotNumber = "יש להזין מספר בלבד";
        public const string NotDate = "התאריך אינו תקין";
        public const string NotBoolean = "הערך אינו תקין";
        public const string Missing = "הוא שדה חובה";

        public static void AddTo(JsonSerializerOptions options)
        {
            Add<int>(options, ParseInt, (w, v) => w.WriteNumberValue(v), NotInteger);
            Add<decimal>(options, ParseDecimal, (w, v) => w.WriteNumberValue(v), NotNumber);
            Add<double>(options, ParseDouble, (w, v) => w.WriteNumberValue(v), NotNumber);
            Add<float>(options, ParseFloat, (w, v) => w.WriteNumberValue(v), NotNumber);
            Add<bool>(options, ParseBool, (w, v) => w.WriteBooleanValue(v), NotBoolean);
            Add<DateTime>(options, ParseDate, (w, v) => w.WriteStringValue(v), NotDate);
            options.Converters.Add(new LenientStringConverter());
        }

        private static void Add<T>(JsonSerializerOptions options, Func<string, T?> parse, Action<Utf8JsonWriter, T> write, string error) where T : struct
        {
            options.Converters.Add(new ValueConverter<T>(parse, write, error));
            options.Converters.Add(new NullableConverter<T>(parse, write, error));
        }

        private const NumberStyles Number = NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint | NumberStyles.AllowExponent;

        private static decimal? ParseDecimal(string s) => decimal.TryParse(s, Number, CultureInfo.InvariantCulture, out var v) ? v : null;

        // "12" and "12.0" are whole numbers; "12.5" and values beyond int are not
        private static int? ParseInt(string s) =>
            ParseDecimal(s) is decimal d && d == decimal.Truncate(d) && d is >= int.MinValue and <= int.MaxValue ? (int)d : null;

        private static double? ParseDouble(string s) => double.TryParse(s, Number, CultureInfo.InvariantCulture, out var v) && double.IsFinite(v) ? v : null;

        private static float? ParseFloat(string s) => float.TryParse(s, Number, CultureInfo.InvariantCulture, out var v) && float.IsFinite(v) ? v : null;

        private static bool? ParseBool(string s) => s.ToLowerInvariant() switch
        {
            "true" or "1" or "כן" => true,
            "false" or "0" or "לא" => false,
            _ => null
        };

        private static readonly string[] DateFormats =
        {
            "dd/MM/yyyy", "d/M/yyyy", "dd.MM.yyyy", "d.M.yyyy", "dd-MM-yyyy",
            "yyyy-MM-dd HH:mm", "yyyy-MM-dd HH:mm:ss", "dd/MM/yyyy HH:mm", "dd/MM/yyyy HH:mm:ss"
        };

        private static DateTime? ParseDate(string s)
        {
            // Same ISO parsing (and Kind) as the default converter
            var json = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(s));
            var reader = new Utf8JsonReader(json);
            reader.Read();
            if (reader.TryGetDateTime(out var iso)) return iso;
            return DateTime.TryParseExact(s, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var v) ? v : null;
        }

        /// <summary>The scalar token as text; null for JSON null and for an empty / blank string.</summary>
        private static string? ReadScalar(ref Utf8JsonReader reader, string error)
        {
            switch (reader.TokenType)
            {
                case JsonTokenType.Null: return null;
                case JsonTokenType.String:
                    var text = reader.GetString()?.Trim();
                    return string.IsNullOrEmpty(text) ? null : text;
                case JsonTokenType.Number: return RawText(ref reader);
                case JsonTokenType.True: return "true";
                case JsonTokenType.False: return "false";
                default: throw new JsonException(error);
            }
        }

        private static string RawText(ref Utf8JsonReader reader) =>
            Encoding.UTF8.GetString(reader.HasValueSequence ? reader.ValueSequence.ToArray() : reader.ValueSpan);

        private sealed class ValueConverter<T>(Func<string, T?> parse, Action<Utf8JsonWriter, T> write, string error) : JsonConverter<T> where T : struct
        {
            public override bool HandleNull => true;
            public override T Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
                ReadScalar(ref reader, error) is string text ? parse(text) ?? throw new JsonException(error) : throw new JsonException(Missing);
            public override void Write(Utf8JsonWriter writer, T value, JsonSerializerOptions options) => write(writer, value);
        }

        private sealed class NullableConverter<T>(Func<string, T?> parse, Action<Utf8JsonWriter, T> write, string error) : JsonConverter<T?> where T : struct
        {
            public override T? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
                ReadScalar(ref reader, error) is string text ? parse(text) ?? throw new JsonException(error) : null;
            public override void Write(Utf8JsonWriter writer, T? value, JsonSerializerOptions options)
            {
                if (value.HasValue) write(writer, value.Value); else writer.WriteNullValue();
            }
        }

        private sealed class LenientStringConverter : JsonConverter<string>
        {
            public override string? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => reader.TokenType switch
            {
                JsonTokenType.String => reader.GetString(),
                JsonTokenType.Number => RawText(ref reader),
                JsonTokenType.True => "true",
                JsonTokenType.False => "false",
                _ => throw new JsonException("יש להזין טקסט")
            };
            public override void Write(Utf8JsonWriter writer, string value, JsonSerializerOptions options) => writer.WriteStringValue(value);
            public override string ReadAsPropertyName(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => reader.GetString()!;
            public override void WriteAsPropertyName(Utf8JsonWriter writer, string value, JsonSerializerOptions options) => writer.WritePropertyName(value);
        }
    }
}
