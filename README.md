\# 📦 StokTakip — Çoklu Depo \& Envanter Yönetim Sistemi



ASP.NET Core Web API, Entity Framework Core, MSSQL ve React (Vite) kullanılarak geliştirilmiş; çoklu depo takibi, atomik transferler, Excel toplu veri aktarımı, geri alma (rollback) ve uçtan uca (E2E) test desteğine sahip tam kapsamlı stok yönetim uygulaması.



\## ✨ Öne Çıkan Özellikler



\- \*\*Çoklu Depo Yönetimi:\*\* Depo ekleme, düzenleme ve hareketi olmayan boş depoları silme.

\- \*\*Atomik Stok Hareketleri:\*\* Depoya giriş, depodan çıkış ve depolar arası transfer işlemlerinde veri bütünlüğü (Transaction).

\- \*\*Negatif Stok Koruması:\*\* Hem tekli işlemlerde hem de toplu Excel yüklemelerinde mevcut stoktan fazla çıkış/transfer engellenir.

\- \*\*İzlenebilirlik \& Ters Kayıt:\*\* Geçmiş hareketler silinmez; tekil ters kayıt veya Excel parti kodu (`\[BATCH:...]`) ile toplu geri alma (rollback) yapılır.

\- \*\*Excel Entegrasyonu (ClosedXML):\*\*

&#x20; - Şablon indirme (Ürün ve Hareket şablonları)

&#x20; - Toplu ürün ekleme ve açılış stoğu aktarma

&#x20; - Toplu Giriş / Çıkış / Transfer yükleme

&#x20; - Anlık stok durumu ve filtrelenmiş hareket geçmişini Excel'e dışa aktarma

\- \*\*Dashboard \& Raporlama (Recharts):\*\* Depolara göre stoklu ürün dağılımı ve son 7 günlük giriş/çıkış hareket grafikleri.

\- \*\*Rol Bazlı Kullanıcı Yönetimi:\*\* Admin ve standart kullanıcı rolleri, şifre sıfırlama ve kullanıcı pasife alma.

\- \*\*Otomatik Uçtan Uca (E2E) Test:\*\* Playwright ile giriş, ürün ekleme, stok girişi, negatif stok engeli ve ters kayıt senaryolarının otomatik doğrulanması.



\## 🛠️ Teknoloji Yığını



\- \*\*Backend:\*\* C#, ASP.NET Core Web API (.NET), Entity Framework Core, ClosedXML

\- \*\*Veritabanı:\*\* Microsoft SQL Server (LocalDB)

\- \*\*Frontend:\*\* React, Vite, Recharts

\- \*\*Test:\*\* Playwright (E2E)



\## 🚀 Kurulum ve Çalıştırma



\### 1. Backend (ASP.NET Core API)

```bash

cd StokTakip.Api

dotnet ef database update

dotnet run

