namespace StokTakip.Api.Models;

public class Product
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty; // Ürün kodu (Benzersiz olacak)
    public string Name { get; set; } = string.Empty; // Ürün adı
    public string Unit { get; set; } = string.Empty; // Birim (Adet, Kg, Metre vb.)
    public decimal MinStock { get; set; }            // Minimum stok miktarı (kg/metre için decimal)
    public bool IsActive { get; set; } = true;       // Hareket görmüş ürün silinmez, pasife alınır
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}