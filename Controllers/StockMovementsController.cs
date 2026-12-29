using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

namespace StokTakip.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class StockMovementsController : ControllerBase
{
    private readonly AppDbContext _context;

    public StockMovementsController(AppDbContext context)
    {
        _context = context;
    }

    // Yardımcı metot: Belirli bir ürünün belirli bir depodaki güncel stoğunu hesaplar
    private async Task<decimal> GetCurrentStockAsync(int productId, int warehouseId)
    {
        return await _context.StockMovements
            .Where(m => m.ProductId == productId && m.WarehouseId == warehouseId)
            .SumAsync(m => (m.Type == MovementType.In || m.Type == MovementType.TransferIn)
                ? m.Quantity
                : -m.Quantity);
    }

    // 1. Depoya Giriş
    [HttpPost("in")]
    public async Task<IActionResult> StockIn([FromBody] StockInOutRequest request)
    {
        if (request.Quantity <= 0)
            return BadRequest(new { message = "Miktar 0'dan büyük olmalıdır." });

        var product = await _context.Products.FindAsync(request.ProductId);
        if (product == null || !product.IsActive)
            return BadRequest(new { message = "Geçerli ve aktif bir ürün seçmelisiniz." });

        var warehouseExists = await _context.Warehouses.AnyAsync(w => w.Id == request.WarehouseId);
        if (!warehouseExists)
            return BadRequest(new { message = "Seçilen depo bulunamadı." });

        var movement = new StockMovement
        {
            ProductId = request.ProductId,
            WarehouseId = request.WarehouseId,
            Type = MovementType.In,
            Quantity = request.Quantity,
            Note = request.Note?.Trim(),
            UserId = request.UserId
        };

        _context.StockMovements.Add(movement);
        await _context.SaveChangesAsync();

        return Ok(new { message = "Stok girişi yapıldı.", movementId = movement.Id });
    }

    // 2. Depodan Çıkış
    [HttpPost("out")]
    public async Task<IActionResult> StockOut([FromBody] StockInOutRequest request)
    {
        if (request.Quantity <= 0)
            return BadRequest(new { message = "Miktar 0'dan büyük olmalıdır." });

        var product = await _context.Products.FindAsync(request.ProductId);
        if (product == null || !product.IsActive)
            return BadRequest(new { message = "Geçerli ve aktif bir ürün seçmelisiniz." });

        var warehouseExists = await _context.Warehouses.AnyAsync(w => w.Id == request.WarehouseId);
        if (!warehouseExists)
            return BadRequest(new { message = "Seçilen depo bulunamadı." });

        // Kural: Bir depodaki stok eksiye düşemez
        var currentStock = await GetCurrentStockAsync(request.ProductId, request.WarehouseId);
        if (currentStock < request.Quantity)
            return BadRequest(new { message = $"Yetersiz stok! Bu depodaki mevcut stok: {currentStock} {product.Unit}" });

        var movement = new StockMovement
        {
            ProductId = request.ProductId,
            WarehouseId = request.WarehouseId,
            Type = MovementType.Out,
            Quantity = request.Quantity,
            Note = request.Note?.Trim(),
            UserId = request.UserId
        };

        _context.StockMovements.Add(movement);
        await _context.SaveChangesAsync();

        return Ok(new { message = "Stok çıkışı yapıldı.", movementId = movement.Id });
    }

    // 3. Depolar Arası Transfer (Atomik Transaction)
    [HttpPost("transfer")]
    public async Task<IActionResult> Transfer([FromBody] StockTransferRequest request)
    {
        if (request.Quantity <= 0)
            return BadRequest(new { message = "Miktar 0'dan büyük olmalıdır." });

        if (request.FromWarehouseId == request.ToWarehouseId)
            return BadRequest(new { message = "Kaynak ve hedef depo aynı olamaz." });

        var product = await _context.Products.FindAsync(request.ProductId);
        if (product == null || !product.IsActive)
            return BadRequest(new { message = "Geçerli ve aktif bir ürün seçmelisiniz." });

        var fromExists = await _context.Warehouses.AnyAsync(w => w.Id == request.FromWarehouseId);
        var toExists = await _context.Warehouses.AnyAsync(w => w.Id == request.ToWarehouseId);
        if (!fromExists || !toExists)
            return BadRequest(new { message = "Kaynak veya hedef depo bulunamadı." });

        // Kural: Transfer yarım kalamaz (Transaction)
        using var transaction = await _context.Database.BeginTransactionAsync();
        try
        {
            var currentStock = await GetCurrentStockAsync(request.ProductId, request.FromWarehouseId);
            if (currentStock < request.Quantity)
                return BadRequest(new { message = $"Kaynak depoda yetersiz stok! Mevcut: {currentStock} {product.Unit}" });

            var transferGroupId = Guid.NewGuid();
            var now = DateTime.UtcNow;

            var outMovement = new StockMovement
            {
                ProductId = request.ProductId,
                WarehouseId = request.FromWarehouseId,
                Type = MovementType.TransferOut,
                Quantity = request.Quantity,
                CreatedAt = now,
                Note = request.Note?.Trim(),
                TransferGroupId = transferGroupId,
                UserId = request.UserId
            };

            var inMovement = new StockMovement
            {
                ProductId = request.ProductId,
                WarehouseId = request.ToWarehouseId,
                Type = MovementType.TransferIn,
                Quantity = request.Quantity,
                CreatedAt = now,
                Note = request.Note?.Trim(),
                TransferGroupId = transferGroupId,
                UserId = request.UserId
            };

            _context.StockMovements.AddRange(outMovement, inMovement);
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();

            return Ok(new { message = "Transfer başarıyla tamamlandı.", transferGroupId });
        }
        catch
        {
            await transaction.RollbackAsync();
            return StatusCode(500, new { message = "Transfer sırasında hata oluştu, işlem geri alındı." });
        }
    }

    // 4. Ters Kayıtla Düzeltme (Girilen hareket silinemez, ters kayıt atılır)
    [HttpPost("{id}/reverse")]
    public async Task<IActionResult> Reverse(int id, [FromQuery] int? userId = null)
    {
        var movement = await _context.StockMovements.FindAsync(id);
        if (movement == null)
            return NotFound(new { message = "Hareket bulunamadı." });

        if (movement.ReversedMovementId != null)
            return BadRequest(new { message = "Ters kayıtların kendisi tekrar tersine çevrilemez." });

        var alreadyReversed = await _context.StockMovements.AnyAsync(m => m.ReversedMovementId == id);
        if (alreadyReversed)
            return BadRequest(new { message = "Bu hareket zaten ters kayıtla düzeltilmiş." });

        using var transaction = await _context.Database.BeginTransactionAsync();
        try
        {
            if (movement.TransferGroupId != null)
            {
                var groupMovements = await _context.StockMovements
                    .Where(m => m.TransferGroupId == movement.TransferGroupId)
                    .ToListAsync();

                var transferIn = groupMovements.First(m => m.Type == MovementType.TransferIn);
                var transferOut = groupMovements.First(m => m.Type == MovementType.TransferOut);

                var targetStock = await GetCurrentStockAsync(transferIn.ProductId, transferIn.WarehouseId);
                if (targetStock < transferIn.Quantity)
                    return BadRequest(new { message = $"Transfer tersine çevrilemez; hedef depoda yeterli stok kalmamış (Mevcut: {targetStock})." });

                var newGroupId = Guid.NewGuid();
                var now = DateTime.UtcNow;

                var reverseOut = new StockMovement
                {
                    ProductId = transferIn.ProductId,
                    WarehouseId = transferIn.WarehouseId,
                    Type = MovementType.TransferOut,
                    Quantity = transferIn.Quantity,
                    CreatedAt = now,
                    Note = $"Ters kayıt (#{transferIn.Id})",
                    TransferGroupId = newGroupId,
                    ReversedMovementId = transferIn.Id,
                    UserId = userId
                };

                var reverseIn = new StockMovement
                {
                    ProductId = transferOut.ProductId,
                    WarehouseId = transferOut.WarehouseId,
                    Type = MovementType.TransferIn,
                    Quantity = transferOut.Quantity,
                    CreatedAt = now,
                    Note = $"Ters kayıt (#{transferOut.Id})",
                    TransferGroupId = newGroupId,
                    ReversedMovementId = transferOut.Id,
                    UserId = userId
                };

                _context.StockMovements.AddRange(reverseOut, reverseIn);
            }
            else
            {
                var isOriginalIn = movement.Type == MovementType.In;

                if (isOriginalIn)
                {
                    var currentStock = await GetCurrentStockAsync(movement.ProductId, movement.WarehouseId);
                    if (currentStock < movement.Quantity)
                        return BadRequest(new { message = $"Bu giriş tersine çevrilemez; depoda yeterli stok yok (Mevcut: {currentStock})." });
                }

                var reverseMovement = new StockMovement
                {
                    ProductId = movement.ProductId,
                    WarehouseId = movement.WarehouseId,
                    Type = isOriginalIn ? MovementType.Out : MovementType.In,
                    Quantity = movement.Quantity,
                    Note = $"Ters kayıt (#{movement.Id})",
                    ReversedMovementId = movement.Id,
                    UserId = userId
                };

                _context.StockMovements.Add(reverseMovement);
            }

            await _context.SaveChangesAsync();
            await transaction.CommitAsync();

            return Ok(new { message = "Ters kayıt başarıyla oluşturuldu." });
        }
        catch
        {
            await transaction.RollbackAsync();
            return StatusCode(500, new { message = "Ters kayıt oluşturulurken hata oluştu." });
        }
    }

    // 5. Stok Durumu (Hangi üründen hangi depoda ne kadar var + Min Stok uyarısı)
    [HttpGet("status")]
    public async Task<IActionResult> GetStockStatus()
    {
        var products = await _context.Products
            .Where(p => p.IsActive)
            .OrderBy(p => p.Code)
            .ToListAsync();

        var warehouses = await _context.Warehouses
            .OrderBy(w => w.Name)
            .ToListAsync();

        var groupedStocks = await _context.StockMovements
            .GroupBy(m => new { m.ProductId, m.WarehouseId })
            .Select(g => new
            {
                g.Key.ProductId,
                g.Key.WarehouseId,
                Quantity = g.Sum(m => (m.Type == MovementType.In || m.Type == MovementType.TransferIn)
                    ? m.Quantity
                    : -m.Quantity)
            })
            .ToListAsync();

        var result = products.Select(p =>
        {
            var warehouseStocks = warehouses.ToDictionary(
                w => w.Id,
                w => groupedStocks.FirstOrDefault(s => s.ProductId == p.Id && s.WarehouseId == w.Id)?.Quantity ?? 0m
            );

            var totalStock = warehouseStocks.Values.Sum();

            return new
            {
                p.Id,
                p.Code,
                p.Name,
                p.Unit,
                p.MinStock,
                TotalStock = totalStock,
                IsBelowMinStock = totalStock < p.MinStock,
                WarehouseStocks = warehouseStocks
            };
        });

        return Ok(new { warehouses, items = result });
    }

    // 6. Hareket Geçmişi (Ürün ve Tarih Filtreli + Sunucu Taraflı Sayfalama + Kullanıcı)
    [HttpGet("history")]
    public async Task<IActionResult> GetHistory(
        [FromQuery] int? productId,
        [FromQuery] DateTime? startDate,
        [FromQuery] DateTime? endDate,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10)
    {
        if (page < 1) page = 1;
        if (pageSize < 1 || pageSize > 100) pageSize = 10;

        var query = _context.StockMovements
            .Include(m => m.Product)
            .Include(m => m.Warehouse)
            .Include(m => m.User)
            .AsQueryable();

        if (productId.HasValue)
            query = query.Where(m => m.ProductId == productId.Value);

        if (startDate.HasValue)
            query = query.Where(m => m.CreatedAt >= startDate.Value.Date);

        if (endDate.HasValue)
            query = query.Where(m => m.CreatedAt < endDate.Value.Date.AddDays(1));

        var totalCount = await query.CountAsync();

        var reversedIds = await _context.StockMovements
            .Where(m => m.ReversedMovementId != null)
            .Select(m => m.ReversedMovementId!.Value)
            .ToListAsync();

        var items = await query
            .OrderByDescending(m => m.CreatedAt)
            .ThenByDescending(m => m.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(m => new
            {
                m.Id,
                m.ProductId,
                ProductCode = m.Product.Code,
                ProductName = m.Product.Name,
                ProductUnit = m.Product.Unit,
                m.WarehouseId,
                WarehouseName = m.Warehouse.Name,
                Type = m.Type.ToString(),
                m.Quantity,
                m.CreatedAt,
                m.Note,
                Username = m.User != null ? m.User.Username : null,
                m.ReversedMovementId,
                IsReversed = reversedIds.Contains(m.Id)
            })
            .ToListAsync();

        return Ok(new
        {
            page,
            pageSize,
            totalCount,
            totalPages = (int)Math.Ceiling(totalCount / (double)pageSize),
            items
        });
    }
    // SON 7 GÜNLÜK GİRİŞ / ÇIKIŞ ÖZETİ (DASHBOARD GRAFİĞİ)
    // SON 7 GÜNLÜK GİRİŞ / ÇIKIŞ İŞLEM SAYISI (DASHBOARD GRAFİĞİ)
    [HttpGet("daily-summary")]
    public async Task<IActionResult> GetDailySummary()
    {
        var today = DateTime.Now.Date;
        var startDate = today.AddDays(-6);

        var movements = await _context.StockMovements
            .Where(m => m.CreatedAt >= startDate)
            .Select(m => new { m.CreatedAt, m.Type })
            .ToListAsync();

        var result = Enumerable.Range(0, 7).Select(offset =>
        {
            var day = startDate.AddDays(offset);
            var dayMovs = movements.Where(m => m.CreatedAt.Date == day);

            var giris = dayMovs.Count(m => m.Type == MovementType.In || m.Type == MovementType.TransferIn);
            var cikis = dayMovs.Count(m => m.Type == MovementType.Out || m.Type == MovementType.TransferOut);

            return new
            {
                date = day.ToString("dd.MM"),
                giris,
                cikis
            };
        });

        return Ok(result);
    }
}

public record StockInOutRequest(int ProductId, int WarehouseId, decimal Quantity, string? Note, int? UserId);
public record StockTransferRequest(int ProductId, int FromWarehouseId, int ToWarehouseId, decimal Quantity, string? Note, int? UserId);