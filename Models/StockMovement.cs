namespace StokTakip.Api.Models;

public enum MovementType
{
    In = 1,          //  girdi
    Out = 2,         //  çıktı
    TransferOut = 3, // transfer çıkış (gönderilen depo)
    TransferIn = 4   // transfer giriş (alan depo)
}

public class StockMovement
{
    public int Id { get; set; }

    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;

    public int WarehouseId { get; set; }
    public Warehouse Warehouse { get; set; } = null!;

    public MovementType Type { get; set; }
    public decimal Quantity { get; set; } // Her zaman +; yönünü type belirler
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public string? Note { get; set; }     // açıklama eklenebilir, örn: "Ürün bozuldu, iade edildi" gibi

    // Transferde çıkış ve giriş kaydını birbirine bağlar
    public Guid? TransferGroupId { get; set; }

    // ters kayıtın logunu tutmak için, örn: iade edilen ürünün hareket kaydı ile iade edenin hareket kaydını bağlamak için
    public int? ReversedMovementId { get; set; }

    public int? UserId { get; set; }
    public User? User { get; set; }
}