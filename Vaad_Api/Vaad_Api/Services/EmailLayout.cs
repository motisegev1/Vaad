using System.Text;
using System.Text.RegularExpressions;

namespace Vaad_Api.Services
{
    /*
     * Shared building blocks for the system's e-mails: one look for every message (RTL Hebrew, teal brand header,
     * details tables, CTA buttons, one footer). Tables + inline CSS only, so Gmail, Outlook (desktop + web) and
     * phone mail apps show the same thing.
     *
     * Every method takes HTML that is already safe: encode user values with H() before passing them in.
     * Values that read left-to-right (emails, phones, dates, codes, ticket numbers) go through Ltr().
     */
    internal static class EmailLayout
    {
        public const string BrandName = "וועד AI";
        public const string Tagline = "מערכת ניהול ועד בית";
        public const string SiteUrl = "https://vaad-ai.co.il";
        public const string SiteHost = "vaad-ai.co.il";
        public const string AdminUrl = SiteUrl + "/admin/#";

        // Palette
        private const string Teal = "#005C55";
        private const string TealDark = "#00463F";
        private const string TealSoft = "#E6F2F0";
        private const string Border = "#D5E3DF";
        private const string Row = "#E7EEEC";
        private const string HeadBg = "#EFF4FF";
        private const string Ink = "#1F2A30";
        private const string Muted = "#5B6B73";
        private const string Font = "'Segoe UI',Tahoma,Arial,Helvetica,sans-serif";
        private const string Mono = "Consolas,'SFMono-Regular','Courier New',monospace";

        public static string H(string? value) => System.Net.WebUtility.HtmlEncode(value ?? string.Empty);

        // Israel time as the server keeps it: DD.MM.YYYY · HH:mm
        public static string Stamp(DateTime? at = null) => (at ?? DateTime.Now).ToString("dd.MM.yyyy · HH:mm");

        // Left-to-right value inside RTL text (email, phone, date, code, #123), monospace digits
        public static string Ltr(string safeHtml) =>
            $@"<span dir=""ltr"" style=""direction:ltr;unicode-bidi:embed;font-family:{Mono};white-space:nowrap;"">{safeHtml}</span>";

        // Like Ltr() but may wrap (long emails on a phone)
        public static string LtrWrap(string safeHtml) =>
            $@"<span dir=""ltr"" style=""direction:ltr;unicode-bidi:embed;font-family:{Mono};word-break:break-all;"">{safeHtml}</span>";

        // ---------- page ----------

        /// <param name="title">document &lt;title&gt;</param>
        /// <param name="icon">emoji shown at the right of the header</param>
        /// <param name="heading">bold header title</param>
        /// <param name="badgeHtml">round tag on the left of the header (safe HTML)</param>
        /// <param name="body">the blocks below, in order</param>
        /// <param name="footerHtml">replaces the one-line footer (safe HTML), e.g. BrandFooter</param>
        /// <param name="footerKind">"הודעה אוטומטית" for users, "התראה אוטומטית" for admins</param>
        /// <param name="preview">hidden line that mail apps show under the subject, also in the phone's notification (safe HTML)</param>
        public static string Page(string title, string icon, string heading, string badgeHtml, string body,
            string footerKind = "הודעה אוטומטית", string? footerHtml = null, string? preview = null)
        {
            // The invisible characters after it keep the start of the mail out of the preview
            var previewHtml = preview == null ? "" :
                $@"<div style=""display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#F3F6F5;mso-hide:all;"">{preview}{string.Concat(Enumerable.Repeat("&#847;&zwnj;&nbsp;", 60))}</div>";
            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
<meta charset=""UTF-8"">
<meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
<meta http-equiv=""X-UA-Compatible"" content=""IE=edge"">
<meta name=""x-apple-disable-message-reformatting"">
<title>{title}</title>
<style>
  body {{ margin:0; padding:0; }}
  a {{ color:{Teal}; }}
  @media only screen and (max-width:620px) {{
    .em-pad {{ padding-left:18px !important; padding-right:18px !important; }}
    .em-btn {{ display:block !important; width:100% !important; }}
    .em-btn-gap {{ display:block !important; height:10px !important; width:auto !important; }}
  }}
</style>
</head>
<body dir=""rtl"" style=""margin:0;padding:0;background-color:#F3F6F5;-webkit-text-size-adjust:100%;"">{previewHtml}
<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""background-color:#F3F6F5;"">
<tr><td align=""center"" style=""padding:24px 12px;"">
<!--[if mso]><table role=""presentation"" dir=""rtl"" width=""600"" cellpadding=""0"" cellspacing=""0"" border=""0""><tr><td><![endif]-->
<table role=""presentation"" dir=""rtl"" lang=""he"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0""
  style=""max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid {Border};border-radius:8px;border-collapse:separate;overflow:hidden;font-family:{Font};color:{Ink};direction:rtl;text-align:right;"">
  <tr><td style=""background-color:{Teal};border-radius:7px 7px 0 0;padding:20px 24px;"" class=""em-pad"">
    <table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"">
      <tr>
        <td width=""44"" valign=""middle"" align=""right"" style=""width:44px;"">
          <div style=""width:40px;height:40px;line-height:40px;border-radius:20px;background-color:{TealDark};text-align:center;font-size:20px;"">{icon}</div>
        </td>
        <td valign=""middle"" align=""right"" style=""padding:0 12px;text-align:right;"">
          <div style=""font-size:18px;line-height:24px;font-weight:bold;color:#FFFFFF;"">{heading}</div>
          <div style=""font-size:13px;line-height:18px;color:#CFE6E2;"">{BrandName} · {Tagline}</div>
        </td>
        <td valign=""middle"" align=""left"" style=""text-align:left;white-space:nowrap;"">
          <span style=""display:inline-block;padding:5px 12px;border-radius:999px;background-color:#FFFFFF;color:{Teal};font-size:12px;line-height:16px;font-weight:bold;"">{badgeHtml}</span>
        </td>
      </tr>
    </table>
  </td></tr>
  <tr><td class=""em-pad"" align=""right"" style=""padding:28px 32px 8px 32px;font-size:15px;line-height:24px;text-align:right;direction:rtl;"">
{body}
  </td></tr>
  <tr><td align=""center"" style=""padding:18px 24px;border-top:1px solid {Border};background-color:#F7FAF9;border-radius:0 0 7px 7px;font-size:12px;line-height:18px;color:{Muted};text-align:center;"">
    {footerHtml ?? $"{BrandName} — {Tagline} · {footerKind} ·&nbsp;©&nbsp;{DateTime.Now.Year}"}
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>";
        }

        // Footer on separate lines: name, site link, "do not reply"
        public static string BrandFooter =>
            $@"<div style=""font-size:14px;line-height:20px;font-weight:bold;color:{Teal};"">{BrandName}</div>
    <div style=""font-size:12px;line-height:18px;color:{Muted};"">{Tagline}</div>
    <div style=""font-size:12px;line-height:18px;margin:6px 0;""><a href=""{SiteUrl}"" target=""_blank"" style=""color:{Teal};text-decoration:none;""><span dir=""ltr"">{SiteHost}</span></a></div>
    <div style=""font-size:12px;line-height:18px;color:{Muted};"">הודעה אוטומטית, אין להשיב למייל זה · ©&nbsp;{DateTime.Now.Year}</div>";

        // ---------- blocks ----------

        public static string Paragraph(string safeHtml, bool muted = false) =>
            $@"<p style=""margin:0 0 16px 0;font-size:15px;line-height:24px;color:{(muted ? Muted : Ink)};text-align:right;"">{safeHtml}</p>";

        public static string Greeting(string safeName) =>
            $@"<p style=""margin:0 0 12px 0;font-size:16px;line-height:24px;font-weight:bold;text-align:right;"">שלום {safeName},</p>";

        public static string SectionTitle(string text) =>
            $@"<div style=""margin:8px 0 10px 0;font-size:15px;line-height:22px;font-weight:bold;color:{Teal};text-align:right;"">{text}</div>";

        // Verification code: dashed box, 6 digits left-to-right
        public static string CodeBox(string safeCode, string caption)
        {
            return $@"<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:4px 0 20px 0;"">
<tr><td align=""center"" style=""border:2px dashed {Teal};border-radius:8px;background-color:{TealSoft};padding:18px 12px;text-align:center;"">
  <div style=""font-size:13px;line-height:18px;color:{Muted};margin-bottom:6px;"">{caption}</div>
  <div dir=""ltr"" style=""direction:ltr;font-family:{Mono};font-size:32px;line-height:40px;font-weight:bold;letter-spacing:8px;color:{Teal};"">{safeCode}</div>
</td></tr>
</table>";
        }

        // One-time code, each digit in its own frame, left-to-right
        public static string CodeDigits(string code, string caption)
        {
            var cells = string.Join($@"
    <td width=""6"" style=""width:6px;font-size:0;line-height:0;"">&nbsp;</td>", code.Select(digit => $@"
    <td width=""42"" height=""52"" align=""center"" valign=""middle"" bgcolor=""#FFFFFF"" style=""width:42px;height:52px;border:1px solid {Teal};border-radius:6px;background-color:#FFFFFF;font-family:{Mono};font-size:26px;line-height:52px;mso-line-height-rule:exactly;font-weight:bold;color:{Teal};text-align:center;"">{H(digit.ToString())}</td>"));
            return $@"<div style=""margin:4px 0 10px 0;font-size:13px;line-height:18px;color:{Muted};text-align:center;"">{caption}</div>
<table role=""presentation"" dir=""ltr"" align=""center"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:0 auto 22px auto;direction:ltr;border-collapse:separate;"">
  <tr>{cells}
  </tr>
</table>";
        }

        // Bordered box with a light header row; label on the right, value on the left
        public static string DetailsTable(string heading, IEnumerable<(string Label, string ValueHtml)> rows)
        {
            var sb = new StringBuilder();
            var list = rows.ToList();
            for (var i = 0; i < list.Count; i++)
            {
                var line = i < list.Count - 1 ? $"border-bottom:1px solid {Row};" : "";
                sb.Append($@"
  <tr>
    <td align=""right"" valign=""top"" width=""38%"" style=""padding:10px 14px;{line}font-size:14px;line-height:20px;color:{Muted};text-align:right;"">{list[i].Label}</td>
    <td align=""left"" valign=""top"" style=""padding:10px 14px;{line}font-size:14px;line-height:20px;color:{Ink};font-weight:bold;text-align:left;"">{list[i].ValueHtml}</td>
  </tr>");
            }

            return $@"<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:0 0 20px 0;border:1px solid {Border};border-radius:8px;border-collapse:separate;overflow:hidden;"">
  <tr><td colspan=""2"" align=""right"" style=""background-color:{HeadBg};padding:10px 14px;border-bottom:1px solid {Border};border-radius:7px 7px 0 0;font-size:14px;line-height:20px;font-weight:bold;color:{Ink};text-align:right;"">{heading}</td></tr>{sb}
</table>";
        }

        public enum Tone { Success, Warning, Info, Brand }

        private static (string Bg, string Edge, string Fg) Colors(Tone tone) => tone switch
        {
            Tone.Success => ("#ECF8F1", "#2E9E5B", "#1D6B3D"),
            Tone.Warning => ("#FFF7E6", "#E0A100", "#7A5600"),
            Tone.Info => (HeadBg, "#4A6CF7", "#253C8F"),
            _ => (TealSoft, Teal, TealDark),
        };

        // One-line strip (✓ confirmation, status line)
        public static string Strip(Tone tone, string safeHtml)
        {
            var (bg, edge, fg) = Colors(tone);
            return $@"<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:0 0 20px 0;"">
<tr><td align=""right"" style=""background-color:{bg};border-right:4px solid {edge};border-radius:6px;padding:12px 14px;font-size:14px;line-height:21px;color:{fg};font-weight:bold;text-align:right;"">{safeHtml}</td></tr>
</table>";
        }

        // Box with a title and free content (notes, warnings, welcome banner)
        public static string Notice(Tone tone, string title, string innerHtml)
        {
            var (bg, edge, fg) = Colors(tone);
            return $@"<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:0 0 20px 0;"">
<tr><td align=""right"" style=""background-color:{bg};border:1px solid {edge};border-radius:8px;padding:14px 16px;text-align:right;"">
  <div style=""font-size:14px;line-height:20px;font-weight:bold;color:{fg};margin-bottom:6px;"">{title}</div>
  <div style=""font-size:14px;line-height:22px;color:{Ink};"">{innerHtml}</div>
</td></tr>
</table>";
        }

        // RTL bullet list built from table rows (Outlook ignores list padding in RTL)
        public static string Bullets(IEnumerable<string> safeItems, string? heading = null)
        {
            var sb = new StringBuilder();
            if (heading != null) sb.Append(SectionTitle(heading));
            sb.Append($@"<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:0 0 18px 0;"">");
            foreach (var item in safeItems)
            {
                sb.Append($@"
<tr>
  <td width=""18"" valign=""top"" align=""right"" style=""width:18px;padding:3px 0;font-size:14px;line-height:22px;color:{Teal};font-weight:bold;text-align:right;"">•</td>
  <td valign=""top"" align=""right"" style=""padding:3px 0;font-size:14px;line-height:22px;color:{Ink};text-align:right;"">{item}</td>
</tr>");
            }
            sb.Append("</table>");
            return sb.ToString();
        }

        // Bordered box around a user's free text (line breaks kept)
        public static string MessageBox(string heading, string safeText)
        {
            return SectionTitle(heading) + $@"<table role=""presentation"" dir=""rtl"" width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:0 0 20px 0;"">
<tr><td align=""right"" style=""background-color:#F7FAF9;border:1px solid {Border};border-radius:8px;padding:14px 16px;font-size:14px;line-height:22px;color:{Ink};text-align:right;white-space:normal;"">{safeText.Replace("\r\n", "\n").Replace("\n", "<br>")}</td></tr>
</table>";
        }

        // Primary CTA (teal) and optional secondary (outlined)
        public static string Buttons(string text, string url, string? secondaryText = null, string? secondaryUrl = null)
        {
            var primary = $@"<td class=""em-btn"" align=""center"" bgcolor=""{Teal}"" style=""border:0;border-radius:6px;background-color:{Teal};"">
      <a href=""{url}"" target=""_blank"" style=""display:inline-block;border:0;outline:none;padding:13px 26px;font-family:{Font};font-size:15px;line-height:20px;font-weight:bold;color:#FFFFFF;text-decoration:none;border-radius:6px;"">{text}</a>
    </td>";
            var secondary = secondaryText != null && secondaryUrl != null
                ? $@"<td class=""em-btn-gap"" width=""12"" style=""width:12px;font-size:0;line-height:0;"">&nbsp;</td>
    <td class=""em-btn"" align=""center"" style=""border-radius:6px;border:1px solid {Teal};background-color:#FFFFFF;"">
      <a href=""{secondaryUrl}"" target=""_blank"" style=""display:inline-block;padding:12px 22px;font-family:{Font};font-size:15px;line-height:20px;font-weight:bold;color:{Teal};text-decoration:none;border-radius:6px;"">{secondaryText}</a>
    </td>"
                : "";
            return $@"<table role=""presentation"" dir=""rtl"" align=""center"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin:6px auto 24px auto;"">
  <tr>
    {primary}
    {secondary}
  </tr>
</table>";
        }

        // Small colored tag (urgency)
        public static string Pill(string safeText, string bg, string fg) =>
            $@"<span style=""display:inline-block;padding:2px 10px;border-radius:999px;background-color:{bg};color:{fg};font-size:12px;line-height:18px;font-weight:bold;"">{safeText}</span>";

        public static string UrgencyPill(string safeUrgency) =>
            safeUrgency.Contains("דחו")
                ? Pill(safeUrgency, "#FDE8E8", "#B42318")
                : Pill(safeUrgency, "#E6F4EA", "#1D6B3D");

        public static string MailLink(string safeEmail) =>
            $@"<a href=""mailto:{safeEmail}"" style=""color:{Teal};text-decoration:none;"">{LtrWrap(safeEmail)}</a>";

        // wa.me link for an Israeli mobile (050-1234567 -> 972501234567); null when the number can't be read
        public static string? WhatsAppUrl(string? phone)
        {
            var digits = Regex.Replace(phone ?? string.Empty, @"\D", "");
            if (digits.StartsWith("00")) digits = digits[2..];
            if (digits.StartsWith("0")) digits = "972" + digits[1..];
            return digits.Length is >= 11 and <= 15 ? $"https://wa.me/{digits}" : null;
        }
    }
}
