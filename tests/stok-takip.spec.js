import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';
const ADMIN_USER = 'admin';
const ADMIN_PASS = 'admin123'; 
test('StokTakip Uçtan Uca (E2E) Senaryosu', async ({ page }) => {
    const testCode = `TEST-${Date.now().toString().slice(-4)}`;

    // Tüm tarayıcı onay pencerelerini (confirm) otomatik kabul et
    page.on('dialog', dialog => dialog.accept());

    // 1. GİRİŞ YAP
    await page.goto(BASE_URL);
    await page.getByPlaceholder('Kullanıcı adınız').fill(ADMIN_USER);
    await page.getByPlaceholder('Parolanız').fill(ADMIN_PASS);
    await page.getByRole('button', { name: 'Giriş yap' }).click();

    // Dashboard ve KPI kartlarının yüklendiğini doğrula
    await expect(page.getByText('Anlık Stok Durumu')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Depolara Göre Stoklu Ürün Sayısı')).toBeVisible();

    // 2. YENİ TEST ÜRÜNÜ EKLE
    await page.getByRole('button', { name: 'Ürünler' }).click();
    await page.getByPlaceholder('Örn: URN-001').fill(testCode);
    await page.getByPlaceholder('Örn: Çelik Vida').fill('Playwright Test Ürünü');
    await page.getByRole('button', { name: 'Ekle', exact: true }).click();
    await expect(page.locator('.alert.success')).toContainText('Yeni ürün eklendi');

    // 3. STOK GİRİŞİ (+100)
    await page.getByRole('button', { name: 'Stok Hareketi' }).click();
    await page.getByPlaceholder('Kod veya ürün adı yaz...').fill(testCode);
    await page.getByText(testCode).first().click();

    // İlk depoyu seç (index 1: "Seçiniz..." sonrası ilk depo)
    const warehouseSelect = page.locator('form select').nth(1);
    await warehouseSelect.selectOption({ index: 1 });
    await page.locator('input[type="number"]').fill('100');
    await page.getByPlaceholder('Örn: İrsaliye #102').fill('E2E Otomatik Giriş');
    await page.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('.alert.success')).toContainText('kaydedildi');

    // 4. NEGATİF STOK KORUMASI TESTİ (99999 çıkış dene -> hata vermeli)
    await page.locator('form select').first().selectOption('out');
    await page.locator('input[type="number"]').fill('99999');
    await page.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.locator('.alert.error')).toBeVisible();

    // 5. HAREKET GEÇMİŞİNDE TERS KAYIT İLE TEMİZLİK
    await page.getByRole('button', { name: 'Hareket Geçmişi' }).click();
    const firstRow = page.locator('tbody tr').first();
    await expect(firstRow).toContainText(testCode);
    await firstRow.getByRole('button', { name: 'Ters Kayıt At' }).click();
    await expect(page.locator('.alert.success')).toBeVisible();

    // 6. TEST ÜRÜNÜNÜ PASİFE AL (VERİTABANINI TEMİZ BIRAK)
    await page.getByRole('button', { name: 'Ürünler' }).click();
    await page.getByPlaceholder('🔍 Ürün kodu veya adına göre ara...').fill(testCode);
    await page.locator('tbody tr').first().getByRole('button', { name: 'Sil' }).click();
    await expect(page.locator('.alert.success')).toBeVisible();
});