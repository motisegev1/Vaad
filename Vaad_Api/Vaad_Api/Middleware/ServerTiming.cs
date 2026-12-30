using System.Data.Common;
using System.Diagnostics;
using System.Globalization;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Vaad_Api.Middleware
{
    /// <summary>
    /// Where the time of one request went. Sent to the client in the standard Server-Timing header, e.g.
    /// "app;dur=412.0, db;dur=35.2;desc=4, log;dur=310.5" (desc of db = number of SQL commands).
    /// The client prints it when its performance debug is on (vaad-app/src/utils/perfDebug.js).
    /// Only durations and a count: no SQL and no data. Outside Development it is sent to signed-in users only.
    /// </summary>
    public sealed class RequestTimings
    {
        private long _dbTicks;
        private long _logTicks;
        private int _dbCommands;

        public void AddDb(TimeSpan duration)
        {
            Interlocked.Add(ref _dbTicks, duration.Ticks);
            Interlocked.Increment(ref _dbCommands);
        }

        public void AddLog(TimeSpan duration) => Interlocked.Add(ref _logTicks, duration.Ticks);

        public string Header(TimeSpan total)
        {
            static string Ms(TimeSpan t) => t.TotalMilliseconds.ToString("0.0", CultureInfo.InvariantCulture);
            return $"app;dur={Ms(total)}, db;dur={Ms(TimeSpan.FromTicks(_dbTicks))};desc={_dbCommands}, log;dur={Ms(TimeSpan.FromTicks(_logTicks))}";
        }

        public static RequestTimings? Of(HttpContext? context) => context?.Items[typeof(RequestTimings)] as RequestTimings;
    }

    public static class ServerTimingExtensions
    {
        public static IApplicationBuilder UseServerTiming(this IApplicationBuilder app, bool isDevelopment) => app.Use(async (context, next) =>
        {
            if (!context.Request.Path.StartsWithSegments("/api")) { await next(); return; }

            var timings = new RequestTimings();
            context.Items[typeof(RequestTimings)] = timings;
            var watch = Stopwatch.StartNew();
            context.Response.OnStarting(() =>
            {
                if (isDevelopment || context.User?.Identity?.IsAuthenticated == true)
                {
                    context.Response.Headers.Append("Server-Timing", timings.Header(watch.Elapsed));
                    context.Response.Headers.Append("Access-Control-Expose-Headers", "Server-Timing");
                }
                return Task.CompletedTask;
            });
            await next();
        });
    }

    /// <summary>Adds the time of every SQL command to the timings of the current request.</summary>
    public sealed class SqlTimingInterceptor : DbCommandInterceptor
    {
        private readonly IHttpContextAccessor _http;

        public SqlTimingInterceptor(IHttpContextAccessor http)
        {
            _http = http;
        }

        private void Add(CommandExecutedEventData data) => RequestTimings.Of(_http.HttpContext)?.AddDb(data.Duration);

        public override DbDataReader ReaderExecuted(DbCommand command, CommandExecutedEventData eventData, DbDataReader result)
        {
            Add(eventData);
            return result;
        }

        public override ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
        {
            Add(eventData);
            return new(result);
        }

        public override int NonQueryExecuted(DbCommand command, CommandExecutedEventData eventData, int result)
        {
            Add(eventData);
            return result;
        }

        public override ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
        {
            Add(eventData);
            return new(result);
        }

        public override object? ScalarExecuted(DbCommand command, CommandExecutedEventData eventData, object? result)
        {
            Add(eventData);
            return result;
        }

        public override ValueTask<object?> ScalarExecutedAsync(DbCommand command, CommandExecutedEventData eventData, object? result, CancellationToken cancellationToken = default)
        {
            Add(eventData);
            return new(result);
        }
    }
}
