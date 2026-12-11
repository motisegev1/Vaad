using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{

        public class CreateManagementCompanyDTO
        {
            [Required(ErrorMessage = "שם החברה הוא שדה חובה")]
            public string Name { get; set; }

            public string? ContactPerson { get; set; }
            public string? Phone { get; set; }
            public string? Email { get; set; }
            public string? Address { get; set; }

            [Required(ErrorMessage = "מזהה בניין הוא שדה חובה")]
            public int BuildingID { get; set; }
        }

        public class UpdateManagementCompanyDTO
        {
            [Required(ErrorMessage = "מזהה חברת הניהול הוא שדה חובה")]
            public int ManagementCompanyID { get; set; }

            [Required(ErrorMessage = "שם החברה הוא שדה חובה")]
            public string Name { get; set; }

            public string? ContactPerson { get; set; }


            public string? Phone { get; set; }
            public string? Email { get; set; }
            public string? Address { get; set; }

            [Required(ErrorMessage = "מזהה בניין הוא שדה חובה")]
            public int BuildingID { get; set; }
        }

        public class ManagementCompanyResponseDTO
        {
            public int ManagementCompanyID { get; set; }
            public string Name { get; set; }
            public string? ContactPerson { get; set; }
            public string? Phone { get; set; }
            public string? Email { get; set; }
            public string? Address { get; set; }
            public int BuildingID { get; set; }
        }
 
}
