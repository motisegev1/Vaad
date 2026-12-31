using Vaad_Api.Middleware;
using Amazon.Runtime.Internal.Util;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.ComponentModel.DataAnnotations;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{

    [ApiController]
    [Route("api/[controller]")]

    [ReadsOnly]
    public class AddressController : Controller
    {

        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILoggerService _loggerService;

        public AddressController(IConfiguration config, ApplicationDbContext context, ILoggerService loggerService)
        {
            _config = config;
            _context = context;
            _loggerService = loggerService;
        }



        [HttpPost("getCitys")]
        public async Task<List<Citys>> Citys()
        {
            try
            {
                return await _context.Citys.ToListAsync();
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AddressController", "Citys", ex);
                // Instead of just 'throw', it's better to include the exception info
                // Also consider logging the exception
                throw new Exception($"Error retrieving cities: {ex.Message}", ex);
            }
        }

        //[HttpPost("getStreets")]
        //public async Task<List<Streets>> Streets()
        //{
        //    try
        //    {
        //        return await _context.Streets.ToListAsync();
        //    }
        //    catch (Exception ex)
        //    {
        //        // Instead of just 'throw', it's better to include the exception info
        //        // Also consider logging the exception
        //        throw new Exception($"Error retrieving cities: {ex.Message}", ex);
        //    }
        //}

        // This is a suggested implementation for your backend API
        // Add this to your AddressController.cs file

        [HttpPost("searchStreets")]
        public async Task<ActionResult<IEnumerable<string>>> SearchStreets([FromBody] StreetSearchRequest request)
        {
            try
            {
                // Validate input
                if (string.IsNullOrEmpty(request.Query) || request.Query.Length < 2)
                {
                    return BadRequest("Search query must be at least 2 characters");
                }

                // Set a reasonable default limit if not specified
                int limit = request.Limit > 0 ? Math.Min(request.Limit, 50) : 20;

                // Use your database context to search streets efficiently
                // Example with Entity Framework and SQL Server
                var results = await _context.Streets
                    .Where(s => s.StreetsName.Contains(request.Query))
                    .OrderBy(s => s.StreetsName)
                    .Take(limit)
                    .Select(s => s.StreetsName)
                    .ToListAsync();

                return Ok(results);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AddressController", "SearchStreets", ex, $"Query: {request?.Query}, Limit: {request?.Limit}");
                return StatusCode(500, "An error occurred while searching streets");
            }
        }

        // Add this class for request binding
        public class StreetSearchRequest
        {
            [Required]
            public string Query { get; set; }

            public int Limit { get; set; } = 20;
        }

        // For the getStreets endpoint, modify it to return only a limited set of streets
        [HttpPost("getStreets")]
        public async Task<ActionResult<IEnumerable<string>>> GetStreets([FromBody] StreetsRequest request)
        {
            try
            {
                // Default limit for initial load
                int limit = request.Limit > 0 ? Math.Min(request.Limit, 100) : 100;

                // Get the most popular streets or a limited set
                // You could order by frequency of use or another measure of popularity
                var streets = await _context.Streets
                    .OrderBy(s => s.StreetsName)
                    .Take(limit)
                    .Select(s => s.StreetsName)
                    .ToListAsync();

                return Ok(streets);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AddressController", "GetStreets", ex, $"Limit: {request?.Limit}");
                return StatusCode(500, "An error occurred while retrieving streets");
            }
        }

        public class StreetsRequest
        {
            public int Limit { get; set; } = 100;
        }

        //[HttpPost("addCity")]
        //public async Task<List<Address>> AddCity()
        //{
        //    try
        //    {
        //        return await _context.Citys.ToListAsync();
        //    }
        //    catch (Exception ex)
        //    {
        //        // Instead of just 'throw', it's better to include the exception info
        //        // Also consider logging the exception
        //        throw new Exception($"Error retrieving cities: {ex.Message}", ex);
        //    }
        //}


        //[HttpPost("addAddress")]
        //public async Task<List<Address>> AddADress()
        //{
        //    try
        //    {
        //        return await _context.Citys.ToListAsync();
        //    }
        //    catch (Exception ex)
        //    {
        //        // Instead of just 'throw', it's better to include the exception info
        //        // Also consider logging the exception
        //        throw new Exception($"Error retrieving cities: {ex.Message}", ex);
        //    }
        //}
    }

}
