namespace Vaad_Api.Filters
{
    /// <summary>
    /// Marks an action whose arguments must never be written to logs
    /// (e.g. login requests carrying a national ID or a password).
    /// </summary>
    [AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
    public sealed class NoArgumentLoggingAttribute : Attribute { }
}
