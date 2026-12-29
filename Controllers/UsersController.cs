using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

namespace StokTakip.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    private readonly AppDbContext _context;

    public UsersController(AppDbContext context)
    {
        _context = context;
    }

    private static string HashPassword(string password)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(password));
        return Convert.ToHexString(bytes);
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var users = await _context.Users
            .OrderBy(u => u.Id)
            .Select(u => new
            {
                u.Id,
                u.Username,
                u.IsAdmin,
                u.IsActive,
                u.CreatedAt
            })
            .ToListAsync();



        return Ok(users);
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Username) || string.IsNullOrWhiteSpace(dto.Password))
            return BadRequest(new { message = "Kullanıcı adı ve parola zorunludur." });

        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Username.ToLower() == dto.Username.Trim().ToLower());

        if (user == null || user.PasswordHash != HashPassword(dto.Password))
            return Unauthorized(new { message = "Kullanıcı adı veya parola hatalı." });

        if (!user.IsActive)
            return Unauthorized(new { message = "Hesabınız pasife alınmıştır. Giriş için yönetici (Admin) ile iletişime geçin." });
        if (user.Username.Equals("admin", StringComparison.OrdinalIgnoreCase) && !user.IsAdmin)
        {
            user.IsAdmin = true;
            await _context.SaveChangesAsync();
        }
        return Ok(new
        {
            user.Id,
            user.Username,
            user.IsAdmin,
            user.IsActive
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest dto)
    {
        var username = dto.Username?.Trim() ?? "";
        if (username.Length < 2)
            return BadRequest(new { message = "Kullanıcı adı en az 2 karakter olmalıdır." });

        if (string.IsNullOrWhiteSpace(dto.Password) || dto.Password.Length < 4)
            return BadRequest(new { message = "Şifre en az 4 karakter olmalıdır." });

        var exists = await _context.Users.AnyAsync(u => u.Username.ToLower() == username.ToLower());
        if (exists)
            return BadRequest(new { message = "Bu kullanıcı adı zaten kayıtlı." });

        var user = new User
        {
            Username = username,
            PasswordHash = HashPassword(dto.Password),
            IsAdmin = false,
            IsActive = true,
            CreatedAt = DateTime.Now
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync();

        return Ok(new { message = $"'{user.Username}' kullanıcısı oluşturuldu." });
    }

    // SİLMEK YERİNE PASİFE AL
    [HttpDelete("{id}")]
    public async Task<IActionResult> Deactivate(int id)
    {
        var user = await _context.Users.FindAsync(id);
        if (user == null)
            return NotFound(new { message = "Kullanıcı bulunamadı." });

        if (user.IsAdmin)
            return BadRequest(new { message = "Admin hesabı pasife alınamaz." });

        user.IsActive = false;
        await _context.SaveChangesAsync();

        return Ok(new { message = $"'{user.Username}' kullanıcısı pasife alındı. Artık giriş yapamaz." });
    }

    // TEKRAR AKTİF ET
    [HttpPut("{id}/activate")]
    public async Task<IActionResult> Activate(int id)
    {
        var user = await _context.Users.FindAsync(id);
        if (user == null)
            return NotFound(new { message = "Kullanıcı bulunamadı." });

        user.IsActive = true;
        await _context.SaveChangesAsync();

        return Ok(new { message = $"'{user.Username}' kullanıcısı tekrar aktif edildi." });
    }

    // ŞİFRE SIFIRLA (SADECE ADMIN)
    [HttpPut("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, [FromBody] ResetPasswordRequest dto)
    {
        var admin = await _context.Users.FindAsync(dto.AdminUserId);
        if (admin == null || !admin.IsAdmin)
            return Unauthorized(new { message = "Bu işlem için Admin yetkisi gereklidir." });

        if (string.IsNullOrWhiteSpace(dto.NewPassword) || dto.NewPassword.Length < 4)
            return BadRequest(new { message = "Yeni şifre en az 4 karakter olmalıdır." });

        var user = await _context.Users.FindAsync(id);
        if (user == null)
            return NotFound(new { message = "Kullanıcı bulunamadı." });

        user.PasswordHash = HashPassword(dto.NewPassword);
        await _context.SaveChangesAsync();

        return Ok(new { message = $"'{user.Username}' kullanıcısının şifresi güncellendi." });
    }
}

public class LoginRequest
{
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public class CreateUserRequest
{
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public class ResetPasswordRequest
{
    public int AdminUserId { get; set; }
    public string NewPassword { get; set; } = string.Empty;
}