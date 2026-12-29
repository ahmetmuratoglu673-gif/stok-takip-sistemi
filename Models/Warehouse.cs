namespace StokTakip.Api.Models;

public class Warehouse
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty; // depo adı Örn: main Depo, ürtm Deposu
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}