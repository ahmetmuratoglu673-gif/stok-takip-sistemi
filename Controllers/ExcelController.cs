using System.Globalization;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

namespace StokTakip.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ExcelController : ControllerBase
{
    private readonly AppDbContext _context;

    public ExcelController(AppDbContext context)
    {
        _context = context;
    }

    private static bool TryReadDecimal(IXLCell cell, out decimal value)
    {
        value = 0;
        if (cell.IsEmpty())
            return false;

        if (cell.DataType == XLDataType.Number)
        {
            value = Convert.ToDecimal(cell.GetDouble());
            return true;
        }

        var text = cell.GetString().Trim();
        if (string.IsNullOrWhiteSpace(text))
            return false;

        return decimal.TryParse(text, NumberStyles.Any, new CultureInfo("tr-TR"), out value)
            || decimal.TryParse(text, NumberStyles.Any, CultureInfo.InvariantCulture, out value);
    }

    // 1. ÜRÜN ŞABLONU İNDİR
    [HttpGet("products-template")]
    public IActionResult DownloadProductsTemplate()
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("UrunSablonu");

        string[] headers = { "UrunKodu", "UrunAdi", "Birim", "MinStok", "DepoAdi", "AcilisStogu" };
        for (int i = 0; i < headers.Length; i++)
        {
            ws.Cell(1, i + 1).Value = headers[i];
            ws.Cell(1, i + 1).Style.Font.Bold = true;
        }

        ws.Cell(2, 1).Value = "STK-3001";
        ws.Cell(2, 2).Value = "Örnek Paslanmaz Civata M8";
        ws.Cell(2, 3).Value = "Adet";
        ws.Cell(2, 4).Value = 100;
        ws.Cell(2, 5).Value = "Ana Depo";
        ws.Cell(2, 6).Value = 500;

        ws.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return File(
            ms.ToArray(),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Urun_Yukleme_Sablonu.xlsx"
        );
    }

    // 2. TOPLU STOK HAREKETİ (GİRİŞ / ÇIKIŞ / TRANSFER) ŞABLONU İNDİR
    [HttpGet("movements-template")]
    public IActionResult DownloadMovementsTemplate()
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("StokHareketleri");

        string[] headers = { "UrunKodu", "DepoAdi", "IslemTipi", "Miktar", "Aciklama", "HedefDepo" };
        for (int i = 0; i < headers.Length; i++)
        {
            ws.Cell(1, i + 1).Value = headers[i];
            ws.Cell(1, i + 1).Style.Font.Bold = true;
        }

        ws.Cell(2, 1).Value = "STK-1005";
        ws.Cell(2, 2).Value = "Ana Depo";
        ws.Cell(2, 3).Value = "Giris";
        ws.Cell(2, 4).Value = 100;
        ws.Cell(2, 5).Value = "İrsaliye #201 - Toplu Giriş";
        ws.Cell(2, 6).Value = "";

        ws.Cell(3, 1).Value = "STK-1006";
        ws.Cell(3, 2).Value = "Üretim Deposu";
        ws.Cell(3, 3).Value = "Cikis";
        ws.Cell(3, 4).Value = 50;
        ws.Cell(3, 5).Value = "Üretim Sarfiyatı";
        ws.Cell(3, 6).Value = "";

        ws.Cell(4, 1).Value = "STK-1007";
        ws.Cell(4, 2).Value = "Ana Depo";
        ws.Cell(4, 3).Value = "Transfer";
        ws.Cell(4, 4).Value = 75;
        ws.Cell(4, 5).Value = "Üretime Sevk";
        ws.Cell(4, 6).Value = "Üretim Deposu";

        ws.Columns().AdjustToContents();

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return File(
            ms.ToArray(),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Stok_Hareket_Sablonu.xlsx"
        );
    }

    // 3. EXCEL'DEN TOPLU ÜRÜN OLUŞTURMA + MEVCUT ÜRÜNE STOK GİRİŞİ
    [HttpPost("import-products")]
    public async Task<IActionResult> ImportProducts(IFormFile file, [FromQuery] int? userId)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Lütfen geçerli bir .xlsx dosyası seçin." });

        var batchId = $"B{DateTime.Now:yyyyMMddHHmmss}";
        var errors = new List<string>();
        int addedProducts = 0;
        int stockAddedToExisting = 0;
        int movementCount = 0;

        var existingProducts = (await _context.Products.ToListAsync())
            .GroupBy(p => p.Code.Trim().ToLowerInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        var warehouses = await _context.Warehouses.ToListAsync();

        using var stream = file.OpenReadStream();
        using var wb = new XLWorkbook(stream);
        var ws = wb.Worksheet(1);
        var lastRow = ws.LastRowUsed()?.RowNumber() ?? 1;

        using var tx = await _context.Database.BeginTransactionAsync();
        try
        {
            for (int row = 2; row <= lastRow; row++)
            {
                var code = ws.Cell(row, 1).GetString().Trim();
                var name = ws.Cell(row, 2).GetString().Trim();
                var unit = ws.Cell(row, 3).GetString().Trim();
                var warehouseName = ws.Cell(row, 5).GetString().Trim();

                if (string.IsNullOrWhiteSpace(code) && string.IsNullOrWhiteSpace(name))
                    continue;

                if (string.IsNullOrWhiteSpace(code))
                {
                    errors.Add($"Satır {row}: Ürün kodu zorunludur.");
                    continue;
                }

                TryReadDecimal(ws.Cell(row, 4), out var minStock);
                TryReadDecimal(ws.Cell(row, 6), out var openingStock);

                var codeKey = code.ToLowerInvariant();
                var wh = warehouses.FirstOrDefault(w =>
                    w.Name.Equals(warehouseName, StringComparison.OrdinalIgnoreCase))
                    ?? warehouses.FirstOrDefault();

                if (existingProducts.TryGetValue(codeKey, out var existingProduct))
                {
                    if (!existingProduct.IsActive)
                    {
                        errors.Add($"Satır {row}: '{code}' ürünü pasif durumda olduğu için atlandı.");
                        continue;
                    }

                    if (openingStock <= 0)
                    {
                        errors.Add($"Satır {row}: '{code}' zaten kayıtlı, miktar 0 veya boş olduğu için stok eklenmedi.");
                        continue;
                    }

                    if (wh == null)
                    {
                        errors.Add($"Satır {row}: Depo bulunamadığı için stok eklenemedi.");
                        continue;
                    }

                    _context.StockMovements.Add(new StockMovement
                    {
                        ProductId = existingProduct.Id,
                        WarehouseId = wh.Id,
                        Type = MovementType.In,
                        Quantity = openingStock,
                        Note = $"Excel Toplu Stok Girişi [BATCH:{batchId}]",
                        CreatedAt = DateTime.Now,
                        UserId = userId
                    });

                    stockAddedToExisting++;
                    movementCount++;
                    continue;
                }

                if (string.IsNullOrWhiteSpace(name))
                {
                    errors.Add($"Satır {row}: Yeni ürün ('{code}') için ürün adı zorunludur.");
                    continue;
                }

                var product = new Product
                {
                    Code = code,
                    Name = name,
                    Unit = string.IsNullOrWhiteSpace(unit) ? "Adet" : unit,
                    MinStock = minStock < 0 ? 0 : minStock,
                    IsActive = true
                };

                _context.Products.Add(product);
                await _context.SaveChangesAsync();

                existingProducts[codeKey] = product;
                addedProducts++;

                if (openingStock > 0)
                {
                    if (wh == null)
                    {
                        errors.Add($"Satır {row}: Depo bulunamadığı için açılış stoğu eklenemedi.");
                        continue;
                    }

                    _context.StockMovements.Add(new StockMovement
                    {
                        ProductId = product.Id,
                        WarehouseId = wh.Id,
                        Type = MovementType.In,
                        Quantity = openingStock,
                        Note = $"Excel Açılış Stoğu [BATCH:{batchId}] [NEW]",
                        CreatedAt = DateTime.Now,
                        UserId = userId
                    });

                    movementCount++;
                }
            }

            await _context.SaveChangesAsync();
            await tx.CommitAsync();
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync();
            return StatusCode(500, new { message = "İçe aktarım sırasında hata oluştu: " + ex.Message });
        }

        return Ok(new
        {
            batchId,
            addedProducts,
            stockAddedToExisting,
            movementCount,
            errors,
            message = $"{addedProducts} yeni ürün eklendi, mevcut ürünlere {stockAddedToExisting} stok girişi yapıldı (toplam {movementCount} hareket)."
        });
    }

    // 4. EXCEL'DEN TOPLU STOK GİRİŞ / ÇIKIŞ / TRANSFER
    [HttpPost("import-movements")]
    public async Task<IActionResult> ImportMovements(IFormFile file, [FromQuery] int? userId)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Lütfen geçerli bir .xlsx dosyası seçin." });

        var batchId = $"M{DateTime.Now:yyyyMMddHHmmss}";
        var errors = new List<string>();
        int inCount = 0;
        int outCount = 0;
        int transferCount = 0;

        var productsByCode = (await _context.Products.ToListAsync())
            .GroupBy(p => p.Code.Trim().ToLowerInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        var warehouses = await _context.Warehouses.ToListAsync();

        var rawMovements = await _context.StockMovements
            .Select(m => new { m.ProductId, m.WarehouseId, m.Type, m.Quantity })
            .ToListAsync();

        var balances = rawMovements
            .GroupBy(m => (m.ProductId, m.WarehouseId))
            .ToDictionary(
                g => g.Key,
                g => g.Sum(m => (m.Type == MovementType.In || m.Type == MovementType.TransferIn) ? m.Quantity : -m.Quantity)
            );

        using var stream = file.OpenReadStream();
        using var wb = new XLWorkbook(stream);
        var ws = wb.Worksheet(1);
        var lastRow = ws.LastRowUsed()?.RowNumber() ?? 1;

        using var tx = await _context.Database.BeginTransactionAsync();
        try
        {
            for (int row = 2; row <= lastRow; row++)
            {
                var code = ws.Cell(row, 1).GetString().Trim();
                var warehouseName = ws.Cell(row, 2).GetString().Trim();
                var typeStr = ws.Cell(row, 3).GetString().Trim();
                var note = ws.Cell(row, 5).GetString().Trim();
                var targetWarehouseName = ws.Cell(row, 6).GetString().Trim();

                if (string.IsNullOrWhiteSpace(code) && string.IsNullOrWhiteSpace(warehouseName) && ws.Cell(row, 4).IsEmpty())
                    continue;

                if (string.IsNullOrWhiteSpace(code))
                {
                    errors.Add($"Satır {row}: Ürün kodu boş olamaz.");
                    continue;
                }

                if (!productsByCode.TryGetValue(code.ToLowerInvariant(), out var product))
                {
                    errors.Add($"Satır {row}: '{code}' kodlu ürün sistemde bulunamadı.");
                    continue;
                }

                if (!product.IsActive)
                {
                    errors.Add($"Satır {row}: '{code}' ürünü pasif durumda olduğu için hareket eklenemez.");
                    continue;
                }

                var wh = warehouses.FirstOrDefault(w =>
                    w.Name.Equals(warehouseName, StringComparison.OrdinalIgnoreCase));

                if (wh == null)
                {
                    errors.Add($"Satır {row}: '{warehouseName}' adlı depo bulunamadı.");
                    continue;
                }

                if (!TryReadDecimal(ws.Cell(row, 4), out var qty) || qty <= 0)
                {
                    errors.Add($"Satır {row}: Miktar 0'dan büyük geçerli bir sayı olmalıdır.");
                    continue;
                }

                var normalizedType = typeStr
                    .Replace("İ", "i").Replace("I", "i").Replace("ı", "i")
                    .Replace("Ş", "s").Replace("ş", "s")
                    .Replace("Ç", "c").Replace("ç", "c")
                    .ToLowerInvariant();

                var key = (product.Id, wh.Id);
                balances.TryGetValue(key, out var currentStock);

                // TRANSFER İŞLEMİ (6. sütun HedefDepo)
                if (normalizedType is "transfer" or "trf")
                {
                    if (string.IsNullOrWhiteSpace(targetWarehouseName))
                    {
                        errors.Add($"Satır {row}: Transfer işlemi için 6. sütunda 'HedefDepo' belirtilmelidir.");
                        continue;
                    }

                    var targetWh = warehouses.FirstOrDefault(w =>
                        w.Name.Equals(targetWarehouseName, StringComparison.OrdinalIgnoreCase));

                    if (targetWh == null)
                    {
                        errors.Add($"Satır {row}: Hedef depo '{targetWarehouseName}' bulunamadı.");
                        continue;
                    }

                    if (targetWh.Id == wh.Id)
                    {
                        errors.Add($"Satır {row}: Kaynak ve hedef depo aynı olamaz.");
                        continue;
                    }

                    if (currentStock < qty)
                    {
                        errors.Add($"Satır {row}: '{code}' için '{wh.Name}' deposunda transfer için yetersiz stok (Mevcut: {currentStock}, İstenen: {qty}).");
                        continue;
                    }

                    var targetKey = (product.Id, targetWh.Id);
                    balances.TryGetValue(targetKey, out var targetStock);
                    balances[key] = currentStock - qty;
                    balances[targetKey] = targetStock + qty;

                    var baseNote = string.IsNullOrWhiteSpace(note) ? "Excel Toplu Transfer" : note;

                    _context.StockMovements.Add(new StockMovement
                    {
                        ProductId = product.Id,
                        WarehouseId = wh.Id,
                        Type = MovementType.TransferOut,
                        Quantity = qty,
                        Note = $"{baseNote} ({wh.Name} → {targetWh.Name}) [BATCH:{batchId}]",
                        CreatedAt = DateTime.Now,
                        UserId = userId
                    });

                    _context.StockMovements.Add(new StockMovement
                    {
                        ProductId = product.Id,
                        WarehouseId = targetWh.Id,
                        Type = MovementType.TransferIn,
                        Quantity = qty,
                        Note = $"{baseNote} ({wh.Name} → {targetWh.Name}) [BATCH:{batchId}]",
                        CreatedAt = DateTime.Now,
                        UserId = userId
                    });

                    transferCount++;
                    continue;
                }

                MovementType movType;
                if (string.IsNullOrWhiteSpace(normalizedType) || normalizedType is "giris" or "in" or "+")
                {
                    movType = MovementType.In;
                }
                else if (normalizedType is "cikis" or "out" or "-")
                {
                    movType = MovementType.Out;
                }
                else
                {
                    errors.Add($"Satır {row}: Geçersiz işlem tipi '{typeStr}'. ('Giris', 'Cikis' veya 'Transfer' yazın.)");
                    continue;
                }

                if (movType == MovementType.Out && currentStock < qty)
                {
                    errors.Add($"Satır {row}: '{code}' için '{wh.Name}' deposunda yetersiz stok (Mevcut: {currentStock}, İstenen Çıkış: {qty}).");
                    continue;
                }

                balances[key] = movType == MovementType.In ? currentStock + qty : currentStock - qty;

                var finalNote = string.IsNullOrWhiteSpace(note)
                    ? $"Excel Toplu Hareket [BATCH:{batchId}]"
                    : $"{note} [BATCH:{batchId}]";

                _context.StockMovements.Add(new StockMovement
                {
                    ProductId = product.Id,
                    WarehouseId = wh.Id,
                    Type = movType,
                    Quantity = qty,
                    Note = finalNote,
                    CreatedAt = DateTime.Now,
                    UserId = userId
                });

                if (movType == MovementType.In) inCount++;
                else outCount++;
            }

            await _context.SaveChangesAsync();
            await tx.CommitAsync();
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync();
            return StatusCode(500, new { message = "Stok hareketleri aktarılırken hata oluştu: " + ex.Message });
        }

        var movementCount = inCount + outCount + (transferCount * 2);
        return Ok(new
        {
            batchId,
            inCount,
            outCount,
            transferCount,
            movementCount,
            errors,
            message = $"Toplam {inCount} giriş, {outCount} çıkış ve {transferCount} transfer işlendi."
        });
    }

    // 5. EXCEL TOPLU GERİ AL
    [HttpPost("rollback/{batchId}")]
    public async Task<IActionResult> RollbackBatch(string batchId, [FromQuery] int? userId)
    {
        if (string.IsNullOrWhiteSpace(batchId))
            return BadRequest(new { message = "Geçersiz parti kodu." });

        var tag = $"[BATCH:{batchId}]";

        var alreadyReversedIds = await _context.StockMovements
            .Where(m => m.ReversedMovementId.HasValue)
            .Select(m => m.ReversedMovementId!.Value)
            .ToHashSetAsync();

        var batchMovements = (await _context.StockMovements
            .Where(m => !m.ReversedMovementId.HasValue && m.Note != null && m.Note.Contains(tag))
            .ToListAsync())
            .Where(m => !alreadyReversedIds.Contains(m.Id))
            .ToList();

        if (batchMovements.Count == 0)
            return NotFound(new { message = "Bu parti koduna ait geri alınabilir hareket bulunamadı." });

        using var tx = await _context.Database.BeginTransactionAsync();
        try
        {
            var newProductIdsToDeactivate = new HashSet<int>();

            foreach (var mov in batchMovements)
            {
                if (mov.Note != null && mov.Note.Contains("[NEW]"))
                    newProductIdsToDeactivate.Add(mov.ProductId);

                var reverseType = (mov.Type == MovementType.In || mov.Type == MovementType.TransferIn)
                    ? MovementType.Out
                    : MovementType.In;

                _context.StockMovements.Add(new StockMovement
                {
                    ProductId = mov.ProductId,
                    WarehouseId = mov.WarehouseId,
                    Type = reverseType,
                    Quantity = mov.Quantity,
                    Note = $"Excel Toplu Geri Alma ({batchId})",
                    CreatedAt = DateTime.Now,
                    UserId = userId,
                    ReversedMovementId = mov.Id
                });
            }

            int deactivatedCount = 0;
            if (newProductIdsToDeactivate.Count > 0)
            {
                var productsToDeactivate = await _context.Products
                    .Where(p => newProductIdsToDeactivate.Contains(p.Id))
                    .ToListAsync();

                foreach (var p in productsToDeactivate)
                    p.IsActive = false;

                deactivatedCount = productsToDeactivate.Count;
            }

            await _context.SaveChangesAsync();
            await tx.CommitAsync();

            var productNote = deactivatedCount > 0 ? $", {deactivatedCount} yeni ürün pasife alındı" : "";
            return Ok(new
            {
                message = $"Parti {batchId} geri alındı: {batchMovements.Count} harekete ters kayıt atıldı{productNote}."
            });
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync();
            return StatusCode(500, new { message = "Geri alma sırasında hata oluştu: " + ex.Message });
        }
    }

    // 6. ANLIK STOK DURUMU EXCEL DIŞA AKTAR
    [HttpGet("export-stock")]
    public async Task<IActionResult> ExportStock()
    {
        var products = await _context.Products.Where(p => p.IsActive).OrderBy(p => p.Code).ToListAsync();
        var warehouses = await _context.Warehouses.OrderBy(w => w.Id).ToListAsync();
        var movements = await _context.StockMovements.ToListAsync();

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("StokDurumu");

        ws.Cell(1, 1).Value = "Kod";
        ws.Cell(1, 2).Value = "Ürün Adı";
        ws.Cell(1, 3).Value = "Birim";
        for (int i = 0; i < warehouses.Count; i++)
            ws.Cell(1, 4 + i).Value = warehouses[i].Name;

        int totalCol = 4 + warehouses.Count;
        ws.Cell(1, totalCol).Value = "Toplam Stok";
        ws.Cell(1, totalCol + 1).Value = "Min. Stok";
        ws.Row(1).Style.Font.Bold = true;

        for (int r = 0; r < products.Count; r++)
        {
            var p = products[r];
            int row = r + 2;
            ws.Cell(row, 1).Value = p.Code;
            ws.Cell(row, 2).Value = p.Name;
            ws.Cell(row, 3).Value = p.Unit;

            decimal grandTotal = 0;
            for (int w = 0; w < warehouses.Count; w++)
            {
                var whId = warehouses[w].Id;
                var qty = movements
                    .Where(m => m.ProductId == p.Id && m.WarehouseId == whId)
                    .Sum(m => (m.Type == MovementType.In || m.Type == MovementType.TransferIn) ? m.Quantity : -m.Quantity);

                ws.Cell(row, 4 + w).Value = qty;
                grandTotal += qty;
            }

            ws.Cell(row, totalCol).Value = grandTotal;
            ws.Cell(row, totalCol + 1).Value = p.MinStock;
        }

        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return File(ms.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Stok_Durumu.xlsx");
    }

    // 7. HAREKET GEÇMİŞİ EXCEL DIŞA AKTAR
    [HttpGet("export-movements")]
    public async Task<IActionResult> ExportMovements(
        [FromQuery] int? productId,
        [FromQuery] DateTime? startDate,
        [FromQuery] DateTime? endDate)
    {
        var query = _context.StockMovements
            .Include(m => m.Product)
            .Include(m => m.Warehouse)
            .Include(m => m.User)
            .AsQueryable();

        if (productId.HasValue) query = query.Where(m => m.ProductId == productId.Value);
        if (startDate.HasValue) query = query.Where(m => m.CreatedAt >= startDate.Value);
        if (endDate.HasValue) query = query.Where(m => m.CreatedAt < endDate.Value.AddDays(1));

        var list = await query.OrderByDescending(m => m.CreatedAt).ToListAsync();

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("HareketGecmisi");

        string[] headers = { "#", "Tarih", "Kullanıcı", "Ürün Kodu", "Ürün Adı", "Depo", "İşlem", "Miktar", "Not" };
        for (int i = 0; i < headers.Length; i++)
        {
            ws.Cell(1, i + 1).Value = headers[i];
            ws.Cell(1, i + 1).Style.Font.Bold = true;
        }

        for (int i = 0; i < list.Count; i++)
        {
            var m = list[i];
            int row = i + 2;
            ws.Cell(row, 1).Value = m.Id;
            ws.Cell(row, 2).Value = m.CreatedAt.ToString("dd.MM.yyyy HH:mm:ss");
            ws.Cell(row, 3).Value = m.User?.Username ?? "-";
            ws.Cell(row, 4).Value = m.Product?.Code ?? "";
            ws.Cell(row, 5).Value = m.Product?.Name ?? "";
            ws.Cell(row, 6).Value = m.Warehouse?.Name ?? "";
            ws.Cell(row, 7).Value = m.Type.ToString();
            ws.Cell(row, 8).Value = m.Quantity;
            ws.Cell(row, 9).Value = m.Note ?? "";
        }

        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return File(ms.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Stok_Hareketleri.xlsx");
    }
}