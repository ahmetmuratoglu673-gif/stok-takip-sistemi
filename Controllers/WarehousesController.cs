using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

namespace StokTakip.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WarehousesController : ControllerBase
{
    private readonly AppDbContext _context;

    public WarehousesController(AppDbContext context)
    {
        _context = context;
    }

    public record WarehouseDto(string Name);

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var list = await _context.Warehouses.OrderBy(w => w.Id).ToListAsync();
        return Ok(list);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] WarehouseDto dto)
    {
        var name = dto.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { message = "Depo adı boş olamaz." });

        var exists = await _context.Warehouses.AnyAsync(w => w.Name.ToLower() == name.ToLower());
        if (exists)
            return BadRequest(new { message = "Bu isimde bir depo zaten mevcut." });

        var wh = new Warehouse { Name = name };
        _context.Warehouses.Add(wh);
        await _context.SaveChangesAsync();
        return Ok(wh);
    }

    // DEPO ADINI DÜZENLE
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] WarehouseDto dto)
    {
        var wh = await _context.Warehouses.FindAsync(id);
        if (wh == null)
            return NotFound(new { message = "Depo bulunamadı." });

        var name = dto.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { message = "Depo adı boş olamaz." });

        var duplicate = await _context.Warehouses.AnyAsync(w => w.Id != id && w.Name.ToLower() == name.ToLower());
        if (duplicate)
            return BadRequest(new { message = "Bu isimde başka bir depo zaten var." });

        wh.Name = name;
        await _context.SaveChangesAsync();
        return Ok(new { wh.Id, wh.Name, message = "Depo adı güncellendi." });
    }

    // HAREKETİ OLMAYAN BOŞ DEPOYU SİL
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var wh = await _context.Warehouses.FindAsync(id);
        if (wh == null)
            return NotFound(new { message = "Depo bulunamadı." });

        var hasMovements = await _context.StockMovements.AnyAsync(m => m.WarehouseId == id);
        if (hasMovements)
            return BadRequest(new { message = "Bu depoya ait stok hareketi geçmişi bulunduğu için silinemez. Sadece adını düzenleyebilirsiniz." });

        _context.Warehouses.Remove(wh);
        await _context.SaveChangesAsync();
        return Ok(new { message = $"'{wh.Name}' deposu silindi." });
    }
}