using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

namespace StokTakip.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ProductsController : ControllerBase
{
    private readonly AppDbContext _context;

    public ProductsController(AppDbContext context)
    {
        _context = context;
    }

    // Ürünleri listele 
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var products = await _context.Products
            .OrderByDescending(p => p.IsActive)
            .ThenBy(p => p.Code)
            .ToListAsync();
        return Ok(products);
    }

    // new ürün add
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] ProductRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Code) || string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Ürün kodu ve adı zorunludur." });

        if (request.MinStock < 0)
            return BadRequest(new { message = "Minimum stok 0'dan küçük olamaz." });

        var normalizedCode = request.Code.Trim().ToUpper();

        // tek ürün kodu
        var exists = await _context.Products.AnyAsync(p => p.Code == normalizedCode);
        if (exists)
            return Conflict(new { message = $"'{normalizedCode}' kodlu ürün zaten kayıtlı." });

        var product = new Product
        {
            Code = normalizedCode,
            Name = request.Name.Trim(),
            Unit = request.Unit.Trim(),
            MinStock = request.MinStock,
            IsActive = true
        };

        _context.Products.Add(product);
        await _context.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAll), new { id = product.Id }, product);
    }

    // ürn güncelle
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(int id, [FromBody] ProductRequest request)
    {
        var product = await _context.Products.FindAsync(id);
        if (product == null)
            return NotFound(new { message = "Ürün bulunamadı." });

        if (string.IsNullOrWhiteSpace(request.Code) || string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Ürün kodu ve adı zorunludur." });

        if (request.MinStock < 0)
            return BadRequest(new { message = "Minimum stok 0'dan küçük olamaz." });

        var normalizedCode = request.Code.Trim().ToUpper();

        // ürünün kod tekrarı var mı kntrl et
        var exists = await _context.Products.AnyAsync(p => p.Code == normalizedCode && p.Id != id);
        if (exists)
            return Conflict(new { message = $"'{normalizedCode}' kodlu başka bir ürün zaten var." });

        product.Code = normalizedCode;
        product.Name = request.Name.Trim();
        product.Unit = request.Unit.Trim();
        product.MinStock = request.MinStock;

        await _context.SaveChangesAsync();
        return Ok(product);
    }

    //  sil areket görmüşse pasife al
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(int id)
    {
        var product = await _context.Products.FindAsync(id);
        if (product == null)
            return NotFound(new { message = "Ürün bulunamadı." });

        var hasMovements = await _context.StockMovements.AnyAsync(m => m.ProductId == id);

        if (hasMovements)
        {
            // Kural: Hareket görmüş ürün silinmez, pasife alınır
            product.IsActive = false;
            await _context.SaveChangesAsync();
            return Ok(new { message = "Ürün daha önce stok hareketi gördüğü için silinmedi, pasife alındı.", isSoftDeleted = true });
        }

        _context.Products.Remove(product);
        await _context.SaveChangesAsync();
        return Ok(new { message = "Ürün kalıcı olarak silindi.", isSoftDeleted = false });
    }
}

public record ProductRequest(string Code, string Name, string Unit, decimal MinStock);