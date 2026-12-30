using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using StokTakip.Api.Data;
using StokTakip.Api.Models;

AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

// db bağlantısı
var databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL");

if (!string.IsNullOrEmpty(databaseUrl))
{
    var uri = new Uri(databaseUrl);
    var userInfo = uri.UserInfo.Split(':');
    var connStr = $"Host={uri.Host};Port={(uri.Port > 0 ? uri.Port : 5432)};Database={uri.AbsolutePath.TrimStart('/')};Username={userInfo[0]};Password={userInfo[1]};SSL Mode=Require;Trust Server Certificate=true";
    builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connStr));
}
else
{
    builder.Services.AddDbContext<AppDbContext>(options =>
        options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));
}

// Frontend için CORS izni
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReact", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("AllowReact");
app.UseHttpsRedirection();
app.UseAuthorization();
app.MapControllers();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();

    var adminHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("admin123")));
    var admin = db.Users.FirstOrDefault(u => u.Username.ToLower() == "admin");

    if (admin == null)
    {
        db.Users.Add(new User
        {
            Username = "admin",
            PasswordHash = adminHash,
            IsAdmin = true,
            IsActive = true
        });
        db.SaveChanges();
    }
    else if (admin.PasswordHash == "admin123" || !admin.IsActive || !admin.IsAdmin)
    {
        admin.Username = "admin";
        admin.PasswordHash = adminHash;
        admin.IsAdmin = true;
        admin.IsActive = true;
        db.SaveChanges();
    }
}

app.Run();