namespace Vaad_Api.ModelDTO
{
    public class ElectricVehicleConsumptionDTO
    {
        public int Id { get; set; }
        public DateTime Date { get; set; }
        public float Counter { get; set; }
        public float PowerConsumption { get; set; }
        public int ParkingNumber { get; set; }
        public string PhoneNumber { get; set; }
        public float TotalPowerConsumptionPerMonth { get; set; }
        public float TotalMoneyNeedPay { get; set; }
        public DateTime? DateCharged { get; set; }
        public float TotalMoneyPaid { get; set; }
        public int BuildingID { get; set; }
        public string ApartmentNumber { get; set; } // the apartment's number, as shown to the user
        public int UserID { get; set; }
        public string UserName { get; set; }
    }

    public class CreateElectricVehicleConsumptionDTO
    {
        public DateTime Date { get; set; }
        public float Counter { get; set; }
        public float PowerConsumption { get; set; }
        public int ParkingNumber { get; set; }
        public string? PhoneNumber { get; set; }
        public float TotalPowerConsumptionPerMonth { get; set; }
        public float TotalMoneyNeedPay { get; set; }
        public DateTime? DateCharged { get; set; }
        public float TotalMoneyPaid { get; set; }
        public int BuildingID { get; set; }
        public string? ApartmentNumber { get; set; } // the apartment's number, as shown to the user
        public int UserID { get; set; }
        public string? UserName { get; set; }
    }

    public class UpdateElectricVehicleConsumptionDTO
    {
        public int Id { get; set; }
        public DateTime Date { get; set; }
        public float Counter { get; set; }
        public float PowerConsumption { get; set; }
        public int ParkingNumber { get; set; }
        public string? PhoneNumber { get; set; }
        public float TotalPowerConsumptionPerMonth { get; set; }
        public float TotalMoneyNeedPay { get; set; }
        public DateTime? DateCharged { get; set; }
        public float TotalMoneyPaid { get; set; }
    }
}
