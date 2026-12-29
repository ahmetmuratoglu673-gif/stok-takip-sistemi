using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

namespace StokTakip.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class DashboardController : ControllerBase
{
    private readonly AppDbContext _context;

    public DashboardController(AppDbContext context)
    {
        _context = context;
    }

    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary()
    {
        var products = await _context.Products.Where(p => p.IsActive).ToListAsync();
        var warehouses = await _context.Warehouses.ToListAsync();
        var movements = await _context.StockMovements.ToListAsync();

        var activeProductIds = products.Select(p => p.Id).ToHashSet();
        var activeMovements = movements.Where(m => activeProductIds.Contains(m.ProductId)).ToList();

        // Ürün bazlı toplam stok ve kritik sayı
        var productTotals = activeMovements
            .GroupBy(m => m.ProductId)
            .ToDictionary(
                g => g.Key,
                g => g.Sum(m => m.Type == MovementType.In || m.Type == MovementType.TransferIn ? m.Quantity : -m.Quantity)
            );

        var criticalCount = products.Count(p =>
        {
            var total = productTotals.TryGetValue(p.Id, out var qty) ? qty : 0;
            return total < p.MinStock;
        });

        // Bugünkü toplam hareket sayısı
        var today = DateTime.Today;
        var todayMovements = movements.Count(m => m.CreatedAt >= today);

        // 1. Grafik: Depo bazlı toplam stok dağılımı
        var warehouseDistribution = warehouses.Select(w => new
        {
            warehouseName = w.Name,
            totalQuantity = activeMovements
                .Where(m => m.WarehouseId == w.Id)
                .Sum(m => m.Type == MovementType.In || m.Type == MovementType.TransferIn ? m.Quantity : -m.Quantity)
        }).ToList();

        // 2. Grafik: Son 14 günlük giriş / çıkış trendi
        var startDay = today.AddDays(-13);
        var dailyTrend = Enumerable.Range(0, 14).Select(offset =>
        {
            var day = startDay.AddDays(offset);
            var nextDay = day.AddDays(1);
            var dayMoves = movements.Where(m => m.CreatedAt >= day && m.CreatedAt < nextDay).ToList();

            return new
            {
                date = day.ToString("dd.MM"),
                totalIn = dayMoves
                    .Where(m => m.Type == MovementType.In || m.Type == MovementType.TransferIn)
                    .Sum(m => m.Quantity),
                totalOut = dayMoves
                    .Where(m => m.Type == MovementType.Out || m.Type == MovementType.TransferOut)
                    .Sum(m => m.Quantity)
            };
        }).ToList();

        return Ok(new
        {
            totalProducts = products.Count,
            totalWarehouses = warehouses.Count,
            criticalCount,
            todayMovements,
            warehouseDistribution,
            dailyTrend
        });
    }
}