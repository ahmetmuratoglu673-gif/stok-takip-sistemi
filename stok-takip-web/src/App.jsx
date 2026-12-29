import { useEffect, useState } from 'react';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    Legend,
} from 'recharts';
import './App.css';

const API_URL = import.meta.env.VITE_API_URL || 'https://localhost:7018/api';

export default function App() {
    // Oturum state'i
    const [currentUser, setCurrentUser] = useState(() => {
        try { return JSON.parse(localStorage.getItem('stok_active_user')); }
        catch { return null; }
    });

    // Giriş formu state'i
    const [loginUsername, setLoginUsername] = useState('');
    const [loginPassword, setLoginPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showForgotInfo, setShowForgotInfo] = useState(false);
    const [loginError, setLoginError] = useState('');

    const [tab, setTab] = useState('status');
    const [viewMode, setViewMode] = useState('cards');
    const [message, setMessage] = useState(null);

    // Stok durumu hızlı arama & kritik filtre
    const [statusSearch, setStatusSearch] = useState('');
    const [onlyCritical, setOnlyCritical] = useState(false);

    // Ürünler sekmesi arama & pasifleri gizle
    const [productSearch, setProductSearch] = useState('');
    const [hideInactiveProducts, setHideInactiveProducts] = useState(false);

    const [products, setProducts] = useState([]);
    const [warehouses, setWarehouses] = useState([]);
    const [users, setUsers] = useState([]);
    const [statusData, setStatusData] = useState({ warehouses: [], items: [] });
    const [dailySummary, setDailySummary] = useState([]);

    // Kullanıcı ekleme formu (Sadece Admin)
    const [uName, setUName] = useState('');
    const [uPassword, setUPassword] = useState('');

    // Şifre sıfırlama modalı (Sadece Admin)
    const [resetModalUser, setResetModalUser] = useState(null);
    const [resetNewPassword, setResetNewPassword] = useState('');
    const [showResetPassword, setShowResetPassword] = useState(false);

    // Ürün formu
    const [editingProductId, setEditingProductId] = useState(null);
    const [pCode, setPCode] = useState('');
    const [pName, setPName] = useState('');
    const [pUnit, setPUnit] = useState('Adet');
    const [pMinStock, setPMinStock] = useState(0);

    // Depo formu (Ekle & Düzenle)
    const [editingWarehouseId, setEditingWarehouseId] = useState(null);
    const [wName, setWName] = useState('');

    // Stok hareketi formu (Aramalı ürün seçici)
    const [mType, setMType] = useState('in');
    const [mProductId, setMProductId] = useState('');
    const [mProductSearch, setMProductSearch] = useState('');
    const [showMProductDropdown, setShowMProductDropdown] = useState(false);
    const [mWarehouseId, setMWarehouseId] = useState('');
    const [mToWarehouseId, setMToWarehouseId] = useState('');
    const [mQuantity, setMQuantity] = useState('');
    const [mNote, setMNote] = useState('');

    // Hareket geçmişi & sayfalama
    const [history, setHistory] = useState({ items: [], page: 1, totalPages: 1, totalCount: 0 });
    const [hProductId, setHProductId] = useState('');
    const [hProductSearch, setHProductSearch] = useState('');
    const [showProductDropdown, setShowProductDropdown] = useState(false);
    const [hStartDate, setHStartDate] = useState('');
    const [hEndDate, setHEndDate] = useState('');
    const [hPage, setHPage] = useState(1);
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Excel içe aktarım & toplu geri alma
    const [importingExcel, setImportingExcel] = useState(false);
    const [importResult, setImportResult] = useState(null);
    const [rollingBackBatch, setRollingBackBatch] = useState(false);

    const showMsg = (text, isError = false) => {
        setMessage({ text, isError });
        setTimeout(() => setMessage(null), 4500);
    };

    const apiFetch = async (path, options = {}) => {
        const res = await fetch(`${API_URL}${path}`, {
            headers: { 'Content-Type': 'application/json' },
            ...options,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Bir hata oluştu.');
        return data;
    };

    const loadBaseData = async () => {
        try {
            const [prods, whs, st, usrs, daily] = await Promise.all([
                apiFetch('/products'),
                apiFetch('/warehouses'),
                apiFetch('/stockmovements/status'),
                apiFetch('/users'),
                apiFetch('/stockmovements/daily-summary').catch(() => []),
            ]);
            setProducts(prods);
            setWarehouses(whs);
            setStatusData(st);
            setUsers(usrs);
            setDailySummary(Array.isArray(daily) ? daily : []);
        } catch (err) {
            showMsg('API bağlantısı kurulamadı. Backend çalışıyor mu? (' + err.message + ')', true);
        }
    };

    const loadHistory = async (pageToLoad = hPage) => {
        setLoadingHistory(true);
        try {
            const params = new URLSearchParams({ page: pageToLoad, pageSize: 10 });
            if (hProductId) params.append('productId', hProductId);
            if (hStartDate) params.append('startDate', hStartDate);
            if (hEndDate) params.append('endDate', hEndDate);
            const data = await apiFetch(`/stockmovements/history?${params.toString()}`);
            setHistory(data);
        } catch (err) {
            showMsg(err.message, true);
        } finally {
            setLoadingHistory(false);
        }
    };

    useEffect(() => {
        if (currentUser) loadBaseData();
    }, [currentUser]);

    useEffect(() => {
        if (currentUser && tab === 'history') loadHistory(hPage);
    }, [tab, hPage, currentUser]);

    // Giriş Yap
    const handleLogin = async (e) => {
        e.preventDefault();
        setLoginError('');
        try {
            const res = await apiFetch('/users/login', {
                method: 'POST',
                body: JSON.stringify({ username: loginUsername, password: loginPassword }),
            });
            const userObj = { id: res.id, username: res.username, isAdmin: res.isAdmin };
            setCurrentUser(userObj);
            localStorage.setItem('stok_active_user', JSON.stringify(userObj));
            setLoginUsername('');
            setLoginPassword('');
            setShowPassword(false);
            setShowForgotInfo(false);
            setTab('status');
        } catch (err) {
            setLoginError(err.message);
        }
    };

    // Çıkış Yap
    const handleLogout = () => {
        setCurrentUser(null);
        localStorage.removeItem('stok_active_user');
        setTab('status');
        setMessage(null);
    };

    // Kullanıcı Ekle / Pasife Al / Aktif Et / Şifre Sıfırla (Sadece Admin)
    const handleUserCreate = async (e) => {
        e.preventDefault();
        try {
            const created = await apiFetch('/users', {
                method: 'POST',
                body: JSON.stringify({ username: uName, password: uPassword }),
            });
            setUName('');
            setUPassword('');
            showMsg(created.message);
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    const handleUserDelete = async (id) => {
        if (!confirm('Bu kullanıcıyı pasife almak istediğinize emin misiniz? Artık giriş yapamayacaktır.')) return;
        try {
            const res = await apiFetch(`/users/${id}`, { method: 'DELETE' });
            showMsg(res.message);
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    const handleUserActivate = async (id) => {
        try {
            const res = await apiFetch(`/users/${id}/activate`, { method: 'PUT' });
            showMsg(res.message);
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        if (!resetModalUser) return;
        try {
            const res = await apiFetch(`/users/${resetModalUser.id}/reset-password`, {
                method: 'PUT',
                body: JSON.stringify({
                    adminUserId: currentUser.id,
                    newPassword: resetNewPassword,
                }),
            });
            showMsg(res.message);
            setResetModalUser(null);
            setResetNewPassword('');
            setShowResetPassword(false);
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    // Ürün Ekle / Güncelle / Sil
    const handleProductSubmit = async (e) => {
        e.preventDefault();
        try {
            const body = JSON.stringify({ code: pCode, name: pName, unit: pUnit, minStock: Number(pMinStock) });
            if (editingProductId) {
                await apiFetch(`/products/${editingProductId}`, { method: 'PUT', body });
                showMsg('Ürün güncellendi.');
            } else {
                await apiFetch('/products', { method: 'POST', body });
                showMsg('Yeni ürün eklendi.');
            }
            setEditingProductId(null);
            setPCode('');
            setPName('');
            setPUnit('Adet');
            setPMinStock(0);
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    const handleProductDelete = async (id) => {
        if (!confirm('Bu ürünü silmek / pasife almak istediğinize emin misiniz?')) return;
        try {
            const res = await apiFetch(`/products/${id}`, { method: 'DELETE' });
            showMsg(res.message);
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    // Depo Ekle / Güncelle / Sil
    const handleWarehouseSubmit = async (e) => {
        e.preventDefault();
        try {
            const body = JSON.stringify({ name: wName });
            if (editingWarehouseId) {
                const res = await apiFetch(`/warehouses/${editingWarehouseId}`, { method: 'PUT', body });
                showMsg(res.message || 'Depo adı güncellendi.');
            } else {
                await apiFetch('/warehouses', { method: 'POST', body });
                showMsg('Yeni depo eklendi.');
            }
            setEditingWarehouseId(null);
            setWName('');
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    const handleWarehouseDelete = async (id, name) => {
        if (!confirm(`"${name}" deposunu silmek istediğinize emin misiniz? (Yalnızca hiç hareketi olmayan boş depolar silinebilir.)`)) return;
        try {
            const res = await apiFetch(`/warehouses/${id}`, { method: 'DELETE' });
            showMsg(res.message);
            if (editingWarehouseId === id) {
                setEditingWarehouseId(null);
                setWName('');
            }
            loadBaseData();
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    // Stok Hareketi (Tekli)
    const handleMovementSubmit = async (e) => {
        e.preventDefault();
        if (!mProductId) {
            showMsg('Lütfen listeden geçerli bir ürün seçin.', true);
            return;
        }
        try {
            if (mType === 'transfer') {
                await apiFetch('/stockmovements/transfer', {
                    method: 'POST',
                    body: JSON.stringify({
                        productId: Number(mProductId),
                        fromWarehouseId: Number(mWarehouseId),
                        toWarehouseId: Number(mToWarehouseId),
                        quantity: Number(mQuantity),
                        note: mNote,
                        userId: currentUser.id,
                    }),
                });
            } else {
                await apiFetch(`/stockmovements/${mType}`, {
                    method: 'POST',
                    body: JSON.stringify({
                        productId: Number(mProductId),
                        warehouseId: Number(mWarehouseId),
                        quantity: Number(mQuantity),
                        note: mNote,
                        userId: currentUser.id,
                    }),
                });
            }
            setMQuantity('');
            setMNote('');
            showMsg(`Stok hareketi ${currentUser.username} tarafından kaydedildi.`);
            setHPage(1);
            await loadBaseData();
            await loadHistory(1);
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    // Ters Kayıt (Tek Satır)
    const handleReverse = async (id) => {
        if (!confirm('Bu hareket için ters kayıt oluşturulsun mu?')) return;
        try {
            const res = await apiFetch(`/stockmovements/${id}/reverse?userId=${currentUser.id}`, { method: 'POST' });
            showMsg(res.message);
            loadBaseData();
            loadHistory(hPage);
        } catch (err) {
            showMsg(err.message, true);
        }
    };

    // Not içinden [BATCH:...] kodunu ayıkla
    const extractBatchId = (note) => {
        if (!note) return null;
        const match = note.match(/\[BATCH:([^\]]+)\]/);
        return match ? match[1] : null;
    };

    // Excel İndir / Ürün İçe Aktar / Hareket İçe Aktar / Toplu Geri Al
    const downloadExcel = (path) => {
        window.open(`${API_URL}${path}`, '_blank');
    };

    const handleExcelUpload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!confirm(`"${file.name}" dosyasındaki ürünleri içe aktarmak istediğinize emin misiniz?`)) return;

        setImportingExcel(true);
        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch(`${API_URL}/excel/import-products?userId=${currentUser.id}`, {
                method: 'POST',
                body: formData,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.message || 'Excel yükleme başarısız.');

            setImportResult(data);
            await loadBaseData();
            await loadHistory(1);
        } catch (err) {
            showMsg(err.message, true);
        } finally {
            setImportingExcel(false);
        }
    };

    const handleMovementExcelUpload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!confirm(`"${file.name}" dosyasındaki toplu stok giriş/çıkış/transfer hareketlerini işlemek istediğinize emin misiniz?`)) return;

        setImportingExcel(true);
        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch(`${API_URL}/excel/import-movements?userId=${currentUser.id}`, {
                method: 'POST',
                body: formData,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.message || 'Stok hareketleri yüklenemedi.');

            setImportResult(data);
            await loadBaseData();
            await loadHistory(1);
        } catch (err) {
            showMsg(err.message, true);
        } finally {
            setImportingExcel(false);
        }
    };

    const handleRollbackBatch = async (batchId) => {
        if (!batchId) return;
        if (!confirm(`Parti ${batchId} yüklemesinin tamamını geri almak istiyor musunuz? Bu partideki tüm hareketlere ters kayıt atılacak ve bu yüklemeyle yeni açılan ürünler pasife alınacaktır.`)) return;

        setRollingBackBatch(true);
        try {
            const data = await apiFetch(`/excel/rollback/${batchId}?userId=${currentUser.id}`, {
                method: 'POST',
            });
            showMsg(data.message);
            setImportResult(null);
            await loadBaseData();
            await loadHistory(tab === 'history' ? hPage : 1);
        } catch (err) {
            showMsg(err.message, true);
        } finally {
            setRollingBackBatch(false);
        }
    };

    const typeInfo = (t) => ({
        In: { label: 'Giriş', cls: 'badge-green' },
        Out: { label: 'Çıkış', cls: 'badge-red' },
        TransferOut: { label: 'Transfer (Çıkış)', cls: 'badge-orange' },
        TransferIn: { label: 'Transfer (Giriş)', cls: 'badge-blue' },
    }[t] || { label: t, cls: 'badge-gray' });

    const getCardLevel = (item) => {
        if (item.isBelowMinStock) return 'crit';
        if (item.minStock > 0 && item.totalStock <= item.minStock * 1.2) return 'warn';
        return 'ok';
    };

    // ==================== GİRİŞ EKRANI ====================
    if (!currentUser) {
        return (
            <div className="login-page">
                <div className="login-wrapper">
                    <img src="/logo.png" alt="StokTakip Logo" className="login-top-logo" />

                    <div className="login-card">
                        <h1>StokTakip’e hoş geldiniz!</h1>
                        <p className="login-sub">
                            Kullanıcı adınız ve parolanız ile hesabınıza güvenli giriş yapabilirsiniz
                        </p>

                        {loginError && <div className="alert error">⚠️ {loginError}</div>}

                        <form onSubmit={handleLogin} className="login-form">
                            <div className="login-input-wrap">
                                <input
                                    className="login-input"
                                    required
                                    autoFocus
                                    autoComplete="username"
                                    value={loginUsername}
                                    onChange={e => setLoginUsername(e.target.value)}
                                    placeholder="Kullanıcı adınız"
                                />
                            </div>

                            <div className="login-input-wrap">
                                <input
                                    className="login-input has-icon"
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    autoComplete="current-password"
                                    value={loginPassword}
                                    onChange={e => setLoginPassword(e.target.value)}
                                    placeholder="Parolanız"
                                />
                                <button
                                    type="button"
                                    className="password-toggle"
                                    onClick={() => setShowPassword(prev => !prev)}
                                    title={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
                                    aria-label={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
                                >
                                    {showPassword ? (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    ) : (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                                            <line x1="1" y1="1" x2="23" y2="23" />
                                        </svg>
                                    )}
                                </button>
                            </div>

                            <div className="login-actions">
                                <button type="submit" className="login-submit-btn">
                                    Giriş yap
                                </button>
                            </div>
                        </form>
                    </div>

                    <button
                        type="button"
                        className="login-forgot-btn"
                        onClick={() => setShowForgotInfo(prev => !prev)}
                    >
                        Parolanızı mı unuttunuz?
                    </button>

                    {showForgotInfo && (
                        <div className="login-forgot-info">
                            Şifrenizi unuttuysanız sistem yöneticiniz (<strong>admin</strong>) ile iletişime geçerek yeni hesap veya şifre talep edebilirsiniz.
                        </div>
                    )}
                </div>
            </div>
        );
    }

    const lowStockCount = statusData.items.filter(i => i.isBelowMinStock).length;

    const filteredStatusItems = statusData.items.filter(item => {
        const q = statusSearch.trim().toLowerCase();
        const matchesText = !q ||
            item.code.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q);
        const matchesCrit = !onlyCritical || item.isBelowMinStock;
        return matchesText && matchesCrit;
    });

    const filteredProducts = products.filter(p => {
        const q = productSearch.trim().toLowerCase();
        const matchesText = !q ||
            p.code.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q);
        const matchesActive = !hideInactiveProducts || p.isActive;
        return matchesText && matchesActive;
    });

    // Dashboard Grafik 1: Depolara Göre Toplam Stok Dağılımı
    const warehouseChartData = statusData.warehouses.map(w => {
        const toplam = statusData.items.reduce((acc, item) => acc + (Number(item.warehouseStocks?.[w.id]) || 0), 0);
        const urunSayisi = statusData.items.filter(item => (Number(item.warehouseStocks?.[w.id]) || 0) > 0).length;
        return { name: w.name, toplam, urunSayisi };
    });

    return (
        <div>
            <header className="topbar">
                <div className="topbar-inner">
                    <div className="brand">
                        <img src="/logo.png" alt="StokTakip Logo" className="brand-logo" />
                        <div>
                            <h1>StokTakip</h1>
                            <span>Depo &amp; Envanter Yönetimi</span>
                        </div>
                    </div>

                    <nav className="tabs">
                        <button className={tab === 'status' ? 'active' : ''} onClick={() => { setTab('status'); loadBaseData(); }}>Stok Durumu</button>
                        <button className={tab === 'movement' ? 'active' : ''} onClick={() => setTab('movement')}>Stok Hareketi</button>
                        <button className={tab === 'history' ? 'active' : ''} onClick={() => { setTab('history'); setHPage(1); loadHistory(1); }}>Hareket Geçmişi</button>
                        <button className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}>Ürünler</button>
                        <button className={tab === 'warehouses' ? 'active' : ''} onClick={() => setTab('warehouses')}>Depolar</button>
                        {currentUser.isAdmin && (
                            <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Kullanıcılar</button>
                        )}
                    </nav>

                    <div className="user-area">
                        <div className="user-tag">
                            <span>👤</span>
                            <span>{currentUser.username}</span>
                            {currentUser.isAdmin && <span className="badge badge-blue" style={{ padding: '2px 7px', fontSize: 10 }}>Admin</span>}
                        </div>
                        <button className="btn btn-danger btn-sm" onClick={handleLogout}>Çıkış Yap</button>
                    </div>
                </div>
            </header>

            <main className="container">
                {message && (
                    <div className={`alert ${message.isError ? 'error' : 'success'}`}>
                        <span>{message.isError ? '⚠️' : '✅'}</span>
                        <span>{message.text}</span>
                    </div>
                )}

                {/* 1. STOK DURUMU + DASHBOARD GRAFİKLERİ */}
                {tab === 'status' && (
                    <>
                        <div className="kpi-grid">
                            <div className="kpi-card">
                                <span className="kpi-label">Aktif Ürün Çeşidi</span>
                                <span className="kpi-value">{statusData.items.length}</span>
                            </div>
                            <div className="kpi-card">
                                <span className="kpi-label">Kayıtlı Depo</span>
                                <span className="kpi-value">{statusData.warehouses.length}</span>
                            </div>
                            <div className={`kpi-card ${lowStockCount > 0 ? 'danger' : ''}`}>
                                <span className="kpi-label">Kritik Seviyedeki Ürünler</span>
                                <span className="kpi-value">{lowStockCount}</span>
                            </div>
                        </div>

                        {/* ÖZET GRAFİKLER (RECHARTS) */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 16 }}>
                            <div className="card" style={{ marginBottom: 0 }}>
                                <div className="card-header" style={{ marginBottom: 10 }}>
                                    <h2 style={{ fontSize: 16 }}>Depolara Göre Stoklu Ürün Sayısı</h2>
                                </div>
                                <div style={{ width: '100%', height: 220 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={warehouseChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                                            <YAxis tick={{ fontSize: 12 }} />
                                            <Tooltip />
                                            <Legend />
                                            <Bar dataKey="urunSayisi" name="Stoklu Ürün Çeşidi" fill="#6366f1" radius={[6, 6, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            <div className="card" style={{ marginBottom: 0 }}>
                                <div className="card-header" style={{ marginBottom: 10 }}>
                                    <h2 style={{ fontSize: 16 }}>Son 7 Günlük Giriş / Çıkış Hareketi</h2>
                                </div>
                                <div style={{ width: '100%', height: 220 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={dailySummary} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                            <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                                            <YAxis tick={{ fontSize: 12 }} />
                                            <Tooltip />
                                            <Legend />
                                            <Bar dataKey="giris" name="Giriş" fill="#22c55e" radius={[6, 6, 0, 0]} />
                                            <Bar dataKey="cikis" name="Çıkış" fill="#ef4444" radius={[6, 6, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                                <h2>Anlık Stok Durumu</h2>
                                <div className="tabs" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <button className={viewMode === 'cards' ? 'active' : ''} onClick={() => setViewMode('cards')}>Kart Görünümü</button>
                                    <button className={viewMode === 'table' ? 'active' : ''} onClick={() => setViewMode('table')}>Tablo Görünümü</button>
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadExcel('/excel/export-stock')}>
                                        Excel İndir
                                    </button>
                                </div>
                            </div>

                            {/* HIZLI ARAMA & KRİTİK FİLTRE ÇUBUĞU */}
                            <div className="form-row" style={{ marginBottom: 16, alignItems: 'center' }}>
                                <div className="form-group" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
                                    <input
                                        type="text"
                                        value={statusSearch}
                                        onChange={e => setStatusSearch(e.target.value)}
                                        placeholder="🔍 Ürün kodu veya adına göre hızlı ara... (Örn: STK-1005 veya Civata)"
                                    />
                                </div>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${onlyCritical ? 'btn-danger' : 'btn-secondary'}`}
                                    onClick={() => setOnlyCritical(prev => !prev)}
                                >
                                    {onlyCritical ? `Kritik Filtre Açık (${lowStockCount})` : `Sadece Kritikler (${lowStockCount})`}
                                </button>
                                {(statusSearch || onlyCritical) && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => { setStatusSearch(''); setOnlyCritical(false); }}
                                    >
                                        Temizle
                                    </button>
                                )}
                                {(statusSearch || onlyCritical) && (
                                    <span className="badge badge-gray">
                                        {filteredStatusItems.length} / {statusData.items.length} ürün
                                    </span>
                                )}
                            </div>

                            {viewMode === 'cards' ? (
                                <div className="stock-grid">
                                    {filteredStatusItems.map(item => {
                                        const level = getCardLevel(item);
                                        return (
                                            <div key={item.id} className="stock-card">
                                                <div className={`stock-card-head ${level}`}>
                                                    <span>{item.name}</span>
                                                    {level === 'crit' && <span className="crit-icon" title="Minimum stok altında!">!</span>}
                                                </div>
                                                <div className="stock-card-sub">{item.code} • {item.unit}</div>
                                                <div className="stock-card-body">
                                                    {statusData.warehouses.map(w => (
                                                        <div key={w.id} className="stock-row">
                                                            <span>{w.name}:</span>
                                                            <strong>{item.warehouseStocks[w.id] ?? 0} {item.unit}</strong>
                                                        </div>
                                                    ))}
                                                    <div className="stock-row total">
                                                        <span>Toplam Stok:</span>
                                                        <span>{item.totalStock} {item.unit}</span>
                                                    </div>
                                                    <div className="stock-row min">
                                                        <span>Kritik Stok:</span>
                                                        <span>{item.minStock} {item.unit}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {filteredStatusItems.length === 0 && (
                                        <p>{statusData.items.length === 0 ? 'Henüz aktif ürün bulunmuyor.' : 'Aramanızla eşleşen ürün bulunamadı.'}</p>
                                    )}
                                </div>
                            ) : (
                                <div className="table-wrap">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Kod</th>
                                                <th>Ürün Adı</th>
                                                <th>Birim</th>
                                                {statusData.warehouses.map(w => <th key={w.id}>{w.name}</th>)}
                                                <th>Toplam</th>
                                                <th>Min. Stok</th>
                                                <th>Durum</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredStatusItems.map(item => (
                                                <tr key={item.id} className={item.isBelowMinStock ? 'low-stock' : ''}>
                                                    <td><strong>{item.code}</strong></td>
                                                    <td>{item.name}</td>
                                                    <td>{item.unit}</td>
                                                    {statusData.warehouses.map(w => (
                                                        <td key={w.id}>{item.warehouseStocks[w.id] ?? 0}</td>
                                                    ))}
                                                    <td><strong>{item.totalStock}</strong></td>
                                                    <td>{item.minStock}</td>
                                                    <td>
                                                        {item.isBelowMinStock
                                                            ? <span className="badge badge-red">Kritik Seviye!</span>
                                                            : <span className="badge badge-green">Yeterli</span>}
                                                    </td>
                                                </tr>
                                            ))}
                                            {filteredStatusItems.length === 0 && (
                                                <tr>
                                                    <td colSpan={6 + statusData.warehouses.length}>
                                                        {statusData.items.length === 0 ? 'Henüz aktif ürün bulunmuyor.' : 'Aramanızla eşleşen ürün bulunamadı.'}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </>
                )}

                {/* 2. STOK HAREKETİ */}
                {tab === 'movement' && (
                    <div className="card">
                        <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                            <h2>Yeni Stok Hareketi</h2>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                <span className="badge badge-blue">İşlemi Yapan: {currentUser.username}</span>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => downloadExcel('/excel/movements-template')}
                                >
                                    Hareket Şablonu İndir
                                </button>
                                <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                                    {importingExcel ? 'Yükleniyor...' : "Excel'den Giriş/Çıkış/Transfer"}
                                    <input
                                        type="file"
                                        accept=".xlsx"
                                        hidden
                                        disabled={importingExcel}
                                        onChange={handleMovementExcelUpload}
                                    />
                                </label>
                            </div>
                        </div>
                        <form onSubmit={handleMovementSubmit} className="form-row">
                            <div className="form-group">
                                <label>İşlem Tipi</label>
                                <select value={mType} onChange={e => setMType(e.target.value)}>
                                    <option value="in">Depoya Giriş</option>
                                    <option value="out">Depodan Çıkış</option>
                                    <option value="transfer">Depolar Arası Transfer</option>
                                </select>
                            </div>

                            {/* ARAMALI ÜRÜN SEÇİCİ */}
                            <div className="form-group" style={{ position: 'relative', minWidth: 250 }}>
                                <label>Ürün (Ara &amp; Seç)</label>
                                <input
                                    type="text"
                                    required
                                    value={mProductSearch}
                                    placeholder="Kod veya ürün adı yaz..."
                                    onFocus={() => setShowMProductDropdown(true)}
                                    onBlur={() => setTimeout(() => setShowMProductDropdown(false), 180)}
                                    onChange={e => {
                                        setMProductSearch(e.target.value);
                                        setMProductId('');
                                        setShowMProductDropdown(true);
                                    }}
                                />
                                {showMProductDropdown && (
                                    <div
                                        style={{
                                            position: 'absolute',
                                            top: '100%',
                                            left: 0,
                                            right: 0,
                                            maxHeight: 220,
                                            overflowY: 'auto',
                                            background: '#fff',
                                            border: '1px solid #cbd5e1',
                                            borderRadius: 8,
                                            boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
                                            zIndex: 50,
                                            marginTop: 4,
                                        }}
                                    >
                                        {(() => {
                                            const activeProds = products.filter(p =>
                                                p.isActive &&
                                                `${p.code} ${p.name}`.toLowerCase().includes(mProductSearch.trim().toLowerCase())
                                            );
                                            if (activeProds.length === 0) {
                                                return <div style={{ padding: '8px 10px', color: '#64748b', fontSize: 13 }}>Eşleşen aktif ürün bulunamadı.</div>;
                                            }
                                            return activeProds.map(p => (
                                                <div
                                                    key={p.id}
                                                    style={{
                                                        padding: '8px 10px',
                                                        cursor: 'pointer',
                                                        background: String(p.id) === String(mProductId) ? '#eef2ff' : '#fff',
                                                    }}
                                                    onMouseDown={() => {
                                                        setMProductId(String(p.id));
                                                        setMProductSearch(`${p.code} - ${p.name} (${p.unit})`);
                                                        setShowMProductDropdown(false);
                                                    }}
                                                >
                                                    <strong>{p.code}</strong> - {p.name} <span style={{ opacity: 0.7 }}>({p.unit})</span>
                                                </div>
                                            ));
                                        })()}
                                    </div>
                                )}
                            </div>

                            <div className="form-group">
                                <label>{mType === 'transfer' ? 'Kaynak Depo' : 'Depo'}</label>
                                <select required value={mWarehouseId} onChange={e => setMWarehouseId(e.target.value)}>
                                    <option value="">Seçiniz...</option>
                                    {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                                </select>
                            </div>
                            {mType === 'transfer' && (
                                <div className="form-group">
                                    <label>Hedef Depo</label>
                                    <select required value={mToWarehouseId} onChange={e => setMToWarehouseId(e.target.value)}>
                                        <option value="">Seçiniz...</option>
                                        {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                                    </select>
                                </div>
                            )}
                            <div className="form-group">
                                <label>Miktar</label>
                                <input type="number" step="0.01" min="0.01" required value={mQuantity} onChange={e => setMQuantity(e.target.value)} />
                            </div>
                            <div className="form-group">
                                <label>Açıklama (Opsiyonel)</label>
                                <input value={mNote} onChange={e => setMNote(e.target.value)} placeholder="Örn: İrsaliye #102" />
                            </div>
                            <button type="submit" className="btn btn-primary">Kaydet</button>
                        </form>
                    </div>
                )}

                {/* 3. HAREKET GEÇMİŞİ */}
                {tab === 'history' && (
                    <div className="card">
                        <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                            <h2>Hareket Geçmişi</h2>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <span className="badge badge-blue">Toplam: {history.totalCount} kayıt</span>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        const qs = new URLSearchParams();
                                        if (hProductId) qs.append('productId', hProductId);
                                        if (hStartDate) qs.append('startDate', hStartDate);
                                        if (hEndDate) qs.append('endDate', hEndDate);
                                        downloadExcel(`/excel/export-movements?${qs.toString()}`);
                                    }}
                                >
                                    Geçmişi Excel İndir
                                </button>
                            </div>
                        </div>
                        <div className="form-row">
                            <div className="form-group" style={{ position: 'relative', minWidth: 240 }}>
                                <label>Ürün Filtresi (Ara)</label>
                                <input
                                    type="text"
                                    value={hProductSearch}
                                    placeholder="Kod veya ürün adı yaz..."
                                    onFocus={() => setShowProductDropdown(true)}
                                    onBlur={() => setTimeout(() => setShowProductDropdown(false), 180)}
                                    onChange={e => {
                                        const val = e.target.value;
                                        setHProductSearch(val);
                                        setShowProductDropdown(true);
                                        if (!val.trim()) setHProductId('');
                                    }}
                                />
                                {showProductDropdown && (
                                    <div
                                        style={{
                                            position: 'absolute',
                                            top: '100%',
                                            left: 0,
                                            right: 0,
                                            maxHeight: 220,
                                            overflowY: 'auto',
                                            background: '#fff',
                                            border: '1px solid #cbd5e1',
                                            borderRadius: 8,
                                            boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
                                            zIndex: 50,
                                            marginTop: 4,
                                        }}
                                    >
                                        <div
                                            style={{ padding: '8px 10px', cursor: 'pointer', fontWeight: 600, borderBottom: '1px solid #f1f5f9' }}
                                            onMouseDown={() => {
                                                setHProductId('');
                                                setHProductSearch('');
                                                setShowProductDropdown(false);
                                            }}
                                        >
                                            Tüm Ürünler
                                        </div>
                                        {(() => {
                                            const filtered = products.filter(p =>
                                                `${p.code} ${p.name}`.toLowerCase().includes(hProductSearch.trim().toLowerCase())
                                            );
                                            if (filtered.length === 0) {
                                                return <div style={{ padding: '8px 10px', color: '#64748b', fontSize: 13 }}>Eşleşen ürün bulunamadı.</div>;
                                            }
                                            return filtered.map(p => (
                                                <div
                                                    key={p.id}
                                                    style={{
                                                        padding: '8px 10px',
                                                        cursor: 'pointer',
                                                        background: String(p.id) === String(hProductId) ? '#eef2ff' : '#fff',
                                                    }}
                                                    onMouseDown={() => {
                                                        setHProductId(String(p.id));
                                                        setHProductSearch(`${p.code} - ${p.name}`);
                                                        setShowProductDropdown(false);
                                                    }}
                                                >
                                                    <strong>{p.code}</strong> - {p.name}
                                                </div>
                                            ));
                                        })()}
                                    </div>
                                )}
                            </div>
                            <div className="form-group">
                                <label>Başlangıç Tarihi</label>
                                <input type="date" value={hStartDate} onChange={e => setHStartDate(e.target.value)} />
                            </div>
                            <div className="form-group">
                                <label>Bitiş Tarihi</label>
                                <input type="date" value={hEndDate} onChange={e => setHEndDate(e.target.value)} />
                            </div>
                            <button type="button" className="btn btn-primary" disabled={loadingHistory} onClick={() => { setHPage(1); loadHistory(1); }}>
                                Filtrele
                            </button>
                            <button type="button" className="btn btn-secondary" disabled={loadingHistory} onClick={() => loadHistory(hPage)}>
                                {loadingHistory ? 'Yenileniyor...' : 'Yenile'}
                            </button>
                        </div>

                        <div className="table-wrap">
                            <table>
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Tarih</th>
                                        <th>İşlemi Yapan</th>
                                        <th>Ürün</th>
                                        <th>Depo</th>
                                        <th>İşlem</th>
                                        <th>Miktar</th>
                                        <th>Not</th>
                                        <th>Düzeltme</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.items.map(m => {
                                        const info = typeInfo(m.type);
                                        const batchId = extractBatchId(m.note);
                                        return (
                                            <tr key={m.id}>
                                                <td>{m.id}</td>
                                                <td>{new Date(m.createdAt).toLocaleString('tr-TR')}</td>
                                                <td>{m.username ? <span className="badge badge-gray">👤 {m.username}</span> : '-'}</td>
                                                <td><strong>{m.productCode}</strong> - {m.productName}</td>
                                                <td>{m.warehouseName}</td>
                                                <td><span className={`badge ${info.cls}`}>{info.label}</span></td>
                                                <td><strong>{m.quantity}</strong> {m.productUnit}</td>
                                                <td>{m.note || '-'}</td>
                                                <td>
                                                    {m.reversedMovementId ? (
                                                        <span className="badge badge-gray">Ters Kayıt</span>
                                                    ) : m.isReversed ? (
                                                        <span className="badge badge-gray">İptal Edildi</span>
                                                    ) : (
                                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                            <button className="btn btn-warning btn-sm" onClick={() => handleReverse(m.id)}>
                                                                Ters Kayıt At
                                                            </button>
                                                            {batchId && (
                                                                <button
                                                                    className="btn btn-danger btn-sm"
                                                                    disabled={rollingBackBatch}
                                                                    title={`Parti ${batchId} yüklemesinin tamamını geri al`}
                                                                    onClick={() => handleRollbackBatch(batchId)}
                                                                >
                                                                    {rollingBackBatch ? 'Geri Alınıyor...' : 'Partiyi Geri Al'}
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {history.items.length === 0 && <tr><td colSpan="9">Kayıt bulunamadı.</td></tr>}
                                </tbody>
                            </table>
                        </div>

                        <div className="pagination">
                            <button className="btn btn-secondary btn-sm" disabled={history.page <= 1} onClick={() => setHPage(p => p - 1)}>← Önceki</button>
                            <span>Sayfa {history.page} / {history.totalPages || 1}</span>
                            <button className="btn btn-secondary btn-sm" disabled={history.page >= history.totalPages} onClick={() => setHPage(p => p + 1)}>Sonraki →</button>
                        </div>
                    </div>
                )}

                {/* 4. ÜRÜNLER */}
                {tab === 'products' && (
                    <div className="card">
                        <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                            <h2>{editingProductId ? 'Ürünü Güncelle' : 'Ürün Yönetimi'}</h2>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => downloadExcel('/excel/products-template')}
                                >
                                    Şablon İndir
                                </button>
                                <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                                    {importingExcel ? 'Yükleniyor...' : "Excel'den İçe Aktar"}
                                    <input
                                        type="file"
                                        accept=".xlsx"
                                        hidden
                                        disabled={importingExcel}
                                        onChange={handleExcelUpload}
                                    />
                                </label>
                            </div>
                        </div>
                        <form onSubmit={handleProductSubmit} className="form-row">
                            <div className="form-group">
                                <label>Ürün Kodu</label>
                                <input required value={pCode} onChange={e => setPCode(e.target.value)} placeholder="Örn: URN-001" />
                            </div>
                            <div className="form-group">
                                <label>Ürün Adı</label>
                                <input required value={pName} onChange={e => setPName(e.target.value)} placeholder="Örn: Çelik Vida" />
                            </div>
                            <div className="form-group">
                                <label>Birim</label>
                                <select value={pUnit} onChange={e => setPUnit(e.target.value)}>
                                    <option value="Adet">Adet</option>
                                    <option value="Kg">Kg</option>
                                    <option value="Metre">Metre</option>
                                    <option value="Litre">Litre</option>
                                    <option value="Kutu">Kutu</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label>Min. Stok</label>
                                <input type="number" step="0.01" min="0" required value={pMinStock} onChange={e => setPMinStock(e.target.value)} />
                            </div>
                            <button type="submit" className="btn btn-primary">{editingProductId ? 'Güncelle' : 'Ekle'}</button>
                            {editingProductId && (
                                <button type="button" className="btn btn-secondary" onClick={() => { setEditingProductId(null); setPCode(''); setPName(''); setPUnit('Adet'); setPMinStock(0); }}>İptal</button>
                            )}
                        </form>

                        {/* ÜRÜNLER ARAMA & PASİFLERİ GİZLE ÇUBUĞU */}
                        <div className="form-row" style={{ marginTop: 12, marginBottom: 12, alignItems: 'center' }}>
                            <div className="form-group" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
                                <input
                                    type="text"
                                    value={productSearch}
                                    onChange={e => setProductSearch(e.target.value)}
                                    placeholder="🔍 Ürün kodu veya adına göre ara..."
                                />
                            </div>
                            <button
                                type="button"
                                className={`btn btn-sm ${hideInactiveProducts ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setHideInactiveProducts(prev => !prev)}
                            >
                                {hideInactiveProducts ? 'Pasifler Gizli' : 'Pasifleri Gizle'}
                            </button>
                            {(productSearch || hideInactiveProducts) && (
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => { setProductSearch(''); setHideInactiveProducts(false); }}
                                >
                                    Temizle
                                </button>
                            )}
                            <span className="badge badge-gray">
                                {filteredProducts.length} / {products.length} ürün
                            </span>
                        </div>

                        <div className="table-wrap">
                            <table>
                                <thead>
                                    <tr><th>Kod</th><th>Ad</th><th>Birim</th><th>Min. Stok</th><th>Durum</th><th>İşlem</th></tr>
                                </thead>
                                <tbody>
                                    {filteredProducts.map(p => (
                                        <tr key={p.id}>
                                            <td><strong>{p.code}</strong></td>
                                            <td>{p.name}</td>
                                            <td>{p.unit}</td>
                                            <td>{p.minStock}</td>
                                            <td>{p.isActive ? <span className="badge badge-green">Aktif</span> : <span className="badge badge-gray">Pasif</span>}</td>
                                            <td style={{ display: 'flex', gap: 6 }}>
                                                <button className="btn btn-secondary btn-sm" onClick={() => { setEditingProductId(p.id); setPCode(p.code); setPName(p.name); setPUnit(p.unit); setPMinStock(p.minStock); }}>Düzenle</button>
                                                {p.isActive && <button className="btn btn-danger btn-sm" onClick={() => handleProductDelete(p.id)}>Sil</button>}
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredProducts.length === 0 && (
                                        <tr><td colSpan="6">Eşleşen ürün bulunamadı.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* 5. DEPOLAR (EKLE / DÜZENLE / BOŞ DEPO SİL) */}
                {tab === 'warehouses' && (
                    <div className="card">
                        <div className="card-header">
                            <h2>{editingWarehouseId ? 'Depo Adını Güncelle' : 'Depo Yönetimi'}</h2>
                        </div>
                        <form onSubmit={handleWarehouseSubmit} className="form-row">
                            <div className="form-group">
                                <label>Depo Adı</label>
                                <input required value={wName} onChange={e => setWName(e.target.value)} placeholder="Örn: Ana Depo" />
                            </div>
                            <button type="submit" className="btn btn-primary">{editingWarehouseId ? 'Güncelle' : 'Depo Ekle'}</button>
                            {editingWarehouseId && (
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => { setEditingWarehouseId(null); setWName(''); }}
                                >
                                    İptal
                                </button>
                            )}
                        </form>

                        <div className="table-wrap">
                            <table>
                                <thead><tr><th>#</th><th>Depo Adı</th><th>İşlem</th></tr></thead>
                                <tbody>
                                    {warehouses.map(w => (
                                        <tr key={w.id}>
                                            <td>{w.id}</td>
                                            <td><strong>{w.name}</strong></td>
                                            <td style={{ display: 'flex', gap: 6 }}>
                                                <button
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => { setEditingWarehouseId(w.id); setWName(w.name); }}
                                                >
                                                    Düzenle
                                                </button>
                                                <button
                                                    className="btn btn-danger btn-sm"
                                                    onClick={() => handleWarehouseDelete(w.id, w.name)}
                                                >
                                                    Sil
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* 6. KULLANICILAR (SADECE ADMIN GÖRÜR) */}
                {tab === 'users' && currentUser.isAdmin && (
                    <div className="card">
                        <div className="card-header">
                            <h2>Kullanıcı Yönetimi (Admin)</h2>
                        </div>
                        <form onSubmit={handleUserCreate} className="form-row">
                            <div className="form-group">
                                <label>Kullanıcı Adı</label>
                                <input required minLength={2} value={uName} onChange={e => setUName(e.target.value)} placeholder="Örn: ahmet" />
                            </div>
                            <div className="form-group">
                                <label>Şifre (En az 4 karakter)</label>
                                <input type="password" required minLength={4} value={uPassword} onChange={e => setUPassword(e.target.value)} placeholder="••••" />
                            </div>
                            <button type="submit" className="btn btn-primary">Kullanıcı Ekle</button>
                        </form>

                        <div className="table-wrap">
                            <table>
                                <thead>
                                    <tr><th>#</th><th>Kullanıcı Adı</th><th>Yetki</th><th>Durum</th><th>Kayıt Tarihi</th><th>İşlem</th></tr>
                                </thead>
                                <tbody>
                                    {users.map(u => (
                                        <tr key={u.id}>
                                            <td>{u.id}</td>
                                            <td><strong>{u.username}</strong></td>
                                            <td>{u.isAdmin ? <span className="badge badge-blue">Admin</span> : <span className="badge badge-gray">Kullanıcı</span>}</td>
                                            <td>
                                                {u.isActive !== false
                                                    ? <span className="badge badge-green">Aktif</span>
                                                    : <span className="badge badge-red">Pasif</span>}
                                            </td>
                                            <td>{new Date(u.createdAt).toLocaleDateString('tr-TR')}</td>
                                            <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                <button
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => {
                                                        setResetModalUser(u);
                                                        setResetNewPassword('');
                                                        setShowResetPassword(false);
                                                    }}
                                                >
                                                    Şifre Sıfırla
                                                </button>
                                                {!u.isAdmin && (
                                                    u.isActive !== false ? (
                                                        <button className="btn btn-danger btn-sm" onClick={() => handleUserDelete(u.id)}>
                                                            Pasife Al
                                                        </button>
                                                    ) : (
                                                        <button className="btn btn-primary btn-sm" onClick={() => handleUserActivate(u.id)}>
                                                            Aktif Et
                                                        </button>
                                                    )
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* ŞİFRE SIFIRLAMA MODALI */}
                {resetModalUser && (
                    <div
                        style={{
                            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999
                        }}
                        onClick={() => setResetModalUser(null)}
                    >
                        <div
                            className="card"
                            style={{ width: '100%', maxWidth: 420, margin: 16 }}
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="card-header">
                                <h2>Şifre Sıfırla: {resetModalUser.username}</h2>
                            </div>
                            <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                <div className="form-group">
                                    <label>Yeni Şifre (En az 4 karakter)</label>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type={showResetPassword ? 'text' : 'password'}
                                            required
                                            minLength={4}
                                            autoFocus
                                            value={resetNewPassword}
                                            onChange={e => setResetNewPassword(e.target.value)}
                                            placeholder="Yeni şifre..."
                                            style={{ flex: 1 }}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => setShowResetPassword(prev => !prev)}
                                        >
                                            {showResetPassword ? 'Gizle' : 'Göster'}
                                        </button>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                                    <button type="button" className="btn btn-secondary" onClick={() => setResetModalUser(null)}>
                                        İptal
                                    </button>
                                    <button type="submit" className="btn btn-primary">
                                        Şifreyi Güncelle
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* EXCEL İÇE AKTARIM ÖZETİ & TOPLU GERİ AL MODALI */}
                {importResult && (
                    <div
                        style={{
                            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999
                        }}
                        onClick={() => setImportResult(null)}
                    >
                        <div
                            className="card"
                            style={{ width: '100%', maxWidth: 480, margin: 16 }}
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="card-header">
                                <h2>Excel İçe Aktarım Özeti</h2>
                            </div>
                            <p style={{ marginBottom: 8 }}>{importResult.message}</p>
                            {importResult.batchId && (
                                <p style={{ fontSize: 13, opacity: 0.8 }}>
                                    Parti Kodu: <strong>{importResult.batchId}</strong>
                                </p>
                            )}
                            {importResult.errors?.length > 0 && (
                                <ul style={{ maxHeight: 160, overflowY: 'auto', fontSize: 13, color: '#b91c1c' }}>
                                    {importResult.errors.map((err, i) => <li key={i}>{err}</li>)}
                                </ul>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
                                {importResult.batchId && importResult.movementCount > 0 && (
                                    <button
                                        type="button"
                                        className="btn btn-warning"
                                        disabled={rollingBackBatch}
                                        onClick={() => handleRollbackBatch(importResult.batchId)}
                                    >
                                        {rollingBackBatch ? 'Geri Alınıyor...' : 'Bu Yüklemeyi Geri Al'}
                                    </button>
                                )}
                                <button type="button" className="btn btn-primary" onClick={() => setImportResult(null)}>
                                    Tamam
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            </main>
        </div>
    );
}