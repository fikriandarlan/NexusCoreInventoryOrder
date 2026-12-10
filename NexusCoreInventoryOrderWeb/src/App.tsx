import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from './api';
import type { Category, Order, Product, User } from './types';

const STATUS_STYLES_DARK: Record<Order['status'], string> = {
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  PAID: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  SHIPPED: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  COMPLETED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  CANCELLED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const STATUS_STYLES_LIGHT: Record<Order['status'], string> = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-300',
  PAID: 'bg-sky-50 text-sky-700 border-sky-300',
  SHIPPED: 'bg-indigo-50 text-indigo-700 border-indigo-300',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-300',
};

// Helper pemformat ribuan otomatis (contoh: 15000000 -> "15.000.000")
function formatThousandsInput(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  if (!digitsOnly) return '';
  return Number(digitsOnly).toLocaleString('id-ID');
}

function parseThousandsToNumber(formatted: string): number {
  const digitsOnly = formatted.replace(/\D/g, '');
  return digitsOnly ? Number(digitsOnly) : 0;
}

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('nexus_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const isDark = theme === 'dark';

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('nexus_theme', next);
      return next;
    });
  };

  // Auth State
  const [token, setToken] = useState<string | null>(localStorage.getItem('nexus_token'));
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('nexus_user');
    return saved ? JSON.parse(saved) : null;
  });

  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('admin@nexuscore.com');
  const [password, setPassword] = useState('Admin123!');
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Navigation & Data State
  const [activeTab, setActiveTab] = useState<'catalog' | 'orders' | 'admin'>('catalog');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  // Filter & Cart State
  const [cacheHeader, setCacheHeader] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'ALL'>('ALL');
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin Create Form State (Harga disimpan terformat ribuan)
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPriceDisplay, setProdPriceDisplay] = useState<string>('15.000.000');
  const [prodStock, setProdStock] = useState<number | ''>(10);
  const [prodCatId, setProdCatId] = useState<number | ''>('');
  const [adminSearch, setAdminSearch] = useState('');

  // Admin Edit Product Modal State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editCatId, setEditCatId] = useState<number | ''>('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriceDisplay, setEditPriceDisplay] = useState<string>('');
  const [editStock, setEditStock] = useState<number>(0);
  const [editIsActive, setEditIsActive] = useState<boolean>(true);
  const [editSubmitting, setEditSubmitting] = useState<boolean>(false);

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const formatRupiah = (val: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const fetchCatalog = async (search = searchQuery, catId: number | 'ALL' = selectedCategoryId) => {
    setLoadingCatalog(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (catId !== 'ALL') params.set('category_id', String(catId));
      const qs = params.toString() ? `?${params.toString()}` : '';

      const [prodRes, catRes] = await Promise.all([
        apiRequest<Product[]>(`/products${qs}`),
        apiRequest<Category[]>('/categories'),
      ]);
      setProducts(prodRes.payload || []);
      setCacheHeader(prodRes.cacheStatus || null);
      setCategories(catRes.payload || []);
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal memuat katalog');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const fetchOrders = async () => {
    if (!token) return;
    setLoadingOrders(true);
    try {
      const res = await apiRequest<Order[]>('/orders', {}, token);
      setOrders(res.payload || []);
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal memuat pesanan');
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchOrderDetail = async (orderId: string) => {
    if (!token) return;
    try {
      const res = await apiRequest<Order>(`/orders/${orderId}`, {}, token);
      setSelectedOrder(res.payload);
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal memuat detail pesanan');
    }
  };

  useEffect(() => {
    if (token) {
      fetchCatalog('', 'ALL');
      fetchOrders();
    }
  }, [token]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (isRegister) {
        await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ full_name: fullName, email, password }),
        });
        notify('ok', 'Akun berhasil didaftarkan! Silakan masuk.');
        setIsRegister(false);
        return;
      }

      const res = await apiRequest<{ access_token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      localStorage.setItem('nexus_token', res.payload.access_token);
      localStorage.setItem('nexus_user', JSON.stringify(res.payload.user));
      setToken(res.payload.access_token);
      setUser(res.payload.user);
      setActiveTab('catalog');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Autentikasi gagal');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('nexus_token');
    localStorage.removeItem('nexus_user');
    setToken(null);
    setUser(null);
    setCart([]);
    setSelectedOrder(null);
  };

  const updateCartQuantity = (product: Product, delta: number) => {
    if (!product.is_active && delta > 0) {
      notify('err', 'Produk nonaktif tidak dapat ditambahkan ke keranjang');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (!existing && delta > 0) {
        if (product.stock <= 0) return prev;
        return [...prev, { product, quantity: 1 }];
      }
      if (!existing) return prev;

      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((i) => i.product.id !== product.id);
      }
      if (nextQty > product.stock) {
        notify('err', `Stok maksimal tersedia hanya ${product.stock} unit`);
        return prev;
      }
      return prev.map((i) => (i.product.id === product.id ? { ...i, quantity: nextQty } : i));
    });
  };

  const handleCheckout = async () => {
    if (!token || cart.length === 0) return;
    setCheckoutLoading(true);
    try {
      await apiRequest(
        '/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            notes: orderNotes,
            items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
          }),
        },
        token
      );
      setCart([]);
      setOrderNotes('');
      notify('ok', 'Checkout berhasil! Stok produk dipotong secara transaksional.');
      await Promise.all([fetchCatalog(), fetchOrders()]);
      setActiveTab('orders');
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Checkout gagal');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    try {
      await apiRequest(`/orders/${orderId}/cancel`, { method: 'PATCH' }, token);
      notify('ok', 'Pesanan dibatalkan & stok otomatis dikembalikan ke gudang.');
      if (selectedOrder?.id === orderId) {
        await fetchOrderDetail(orderId);
      }
      await Promise.all([fetchCatalog(), fetchOrders()]);
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal membatalkan pesanan');
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: string) => {
    if (!token) return;
    try {
      await apiRequest(
        `/orders/${orderId}/status`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        token
      );
      notify('ok', `Status pesanan diperbarui ke ${status}`);
      if (selectedOrder?.id === orderId) {
        await fetchOrderDetail(orderId);
      }
      await Promise.all([fetchCatalog(), fetchOrders()]);
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal mengubah status');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await apiRequest(
        '/categories',
        { method: 'POST', body: JSON.stringify({ name: newCatName, description: newCatDesc }) },
        token
      );
      setNewCatName('');
      setNewCatDesc('');
      notify('ok', 'Kategori baru berhasil ditambahkan.');
      fetchCatalog();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal membuat kategori');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const numericPrice = parseThousandsToNumber(prodPriceDisplay);
    if (numericPrice <= 0) {
      notify('err', 'Harga satuan harus lebih besar dari 0');
      return;
    }
    try {
      await apiRequest(
        '/products',
        {
          method: 'POST',
          body: JSON.stringify({
            category_id: prodCatId === '' ? null : Number(prodCatId),
            sku: prodSku,
            name: prodName,
            description: prodDesc,
            price: numericPrice,
            stock: Number(prodStock),
          }),
        },
        token
      );
      setProdSku('');
      setProdName('');
      setProdDesc('');
      setProdPriceDisplay('15.000.000');
      notify('ok', 'Produk baru tersimpan & cache Redis di-invalidate.');
      fetchCatalog();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal menambahkan produk');
    }
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setEditCatId(product.category_id ?? '');
    setEditName(product.name);
    setEditDesc(product.description || '');
    setEditPriceDisplay(product.price.toLocaleString('id-ID'));
    setEditStock(product.stock);
    setEditIsActive(product.is_active);
  };

  const handleUpdateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingProduct) return;
    const numericPrice = parseThousandsToNumber(editPriceDisplay);
    if (numericPrice <= 0) {
      notify('err', 'Harga satuan harus lebih besar dari 0');
      return;
    }
    setEditSubmitting(true);
    try {
      await apiRequest(
        `/products/${editingProduct.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            category_id: editCatId === '' ? null : Number(editCatId),
            name: editName,
            description: editDesc,
            price: numericPrice,
            stock: Number(editStock),
            is_active: editIsActive,
          }),
        },
        token
      );
      notify('ok', `Produk "${editName}" berhasil diperbarui.`);
      setEditingProduct(null);
      await fetchCatalog();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal memperbarui produk');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteProduct = async (id: string, name: string) => {
    if (!token) return;
    if (!window.confirm(`Hapus produk "${name}" dari inventaris?`)) return;
    try {
      await apiRequest(`/products/${id}`, { method: 'DELETE' }, token);
      notify('ok', `Produk "${name}" berhasil dihapus.`);
      fetchCatalog();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal menghapus produk');
    }
  };

  const totalStockUnits = useMemo(
    () => products.reduce((acc, p) => acc + p.stock, 0),
    [products]
  );

  const filteredAdminProducts = useMemo(() => {
    const q = adminSearch.toLowerCase().trim();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q)
    );
  }, [products, adminSearch]);

  // Helper Theme Classes
  const pageBg = isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900';
  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800'
    : 'bg-white border-slate-200 shadow-sm';
  const subCardBg = isDark
    ? 'bg-slate-950/90 border-slate-800'
    : 'bg-slate-50 border-slate-200';
  const inputStyle = isDark
    ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-emerald-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const labelText = isDark ? 'text-slate-300' : 'text-slate-700';
  const tableHeaderBg = isDark
    ? 'bg-slate-950/80 border-slate-800 text-slate-400'
    : 'bg-slate-100 border-slate-200 text-slate-600';
  const tableRowHover = isDark
    ? 'divide-slate-800/80 [&>tr:hover]:bg-slate-800/30'
    : 'divide-slate-200 [&>tr:hover]:bg-slate-50';
  const statusStyles = isDark ? STATUS_STYLES_DARK : STATUS_STYLES_LIGHT;

  // =========================================================================
  // HALAMAN 1: LOGIN & REGISTER
  // =========================================================================
  if (!token || !user) {
    return (
      <div className={`min-h-screen ${pageBg} grid grid-cols-1 lg:grid-cols-12 relative`}>
        <button
          type="button"
          onClick={toggleTheme}
          title={isDark ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
          className={`fixed top-5 right-5 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
            isDark
              ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100 shadow-sm'
          }`}
        >
          <span>{isDark ? '☀ Mode Terang' : '☾ Mode Gelap'}</span>
        </button>

        <div
          className={`hidden lg:flex lg:col-span-6 border-r p-12 flex-col justify-between ${
            isDark
              ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 border-slate-800'
              : 'bg-gradient-to-br from-white via-slate-50 to-emerald-50 border-slate-200'
          }`}
        >
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Enterprise Resource & Order Engine
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight mt-6 leading-tight">
              NexusCore <span className="text-emerald-500">ERP</span>
            </h1>
            <p className={`${mutedText} mt-4 text-base leading-relaxed max-w-lg`}>
              Sistem manajemen inventaris dan transaksi pesanan real-time dengan penguncian stok tingkat baris database dan caching berkecepatan tinggi.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 my-8">
            <div className={`p-4 rounded-xl border ${subCardBg}`}>
              <div className="text-emerald-500 font-mono text-xs font-bold">ACID LOCKING</div>
              <div className="text-sm font-semibold mt-1">Zero Race-Condition</div>
              <p className={`text-xs ${mutedText} mt-1`}>
                PostgreSQL <code>SELECT FOR UPDATE</code> menjamin stok tidak pernah minus saat checkout bersamaan.
              </p>
            </div>
            <div className={`p-4 rounded-xl border ${subCardBg}`}>
              <div className="text-sky-500 font-mono text-xs font-bold">REDIS CACHE-ASIDE</div>
              <div className="text-sm font-semibold mt-1">Sub-Millisecond Read</div>
              <p className={`text-xs ${mutedText} mt-1`}>
                Katalog produk otomatis ter-cache di Redis dan ter-invalidate saat stok berubah.
              </p>
            </div>
            <div className={`p-4 rounded-xl border ${subCardBg}`}>
              <div className="text-amber-500 font-mono text-xs font-bold">JWT + RBAC</div>
              <div className="text-sm font-semibold mt-1">Role Access Control</div>
              <p className={`text-xs ${mutedText} mt-1`}>
                Pemisahan hak akses ketat antara Administrator Gudang dan Staf/Pengguna.
              </p>
            </div>
            <div className={`p-4 rounded-xl border ${subCardBg}`}>
              <div className="text-indigo-500 font-mono text-xs font-bold">AUDIT TRAIL</div>
              <div className="text-sm font-semibold mt-1">Stock Ledger</div>
              <p className={`text-xs ${mutedText} mt-1`}>
                Setiap mutasi stok (<code>IN</code>, <code>OUT</code>, <code>RETURN</code>) tercatat permanen.
              </p>
            </div>
          </div>

          <div className={`text-xs ${mutedText} flex items-center justify-between`}>
            <span>Go • PostgreSQL 16 • Redis • React TypeScript</span>
            <a
              href="http://localhost:8081"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-500 font-medium hover:underline"
            >
              Buka Adminer DB →
            </a>
          </div>
        </div>

        <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
          <div className={`w-full max-w-md border rounded-2xl p-8 shadow-xl ${cardBg}`}>
            <div className="mb-6">
              <span className="lg:hidden text-xs font-bold uppercase tracking-wider text-emerald-500">
                NexusCore ERP
              </span>
              <h2 className="text-2xl font-bold mt-1">
                {isRegister ? 'Registrasi Akun Staf' : 'Masuk ke Dashboard'}
              </h2>
              <p className={`text-sm ${mutedText} mt-1`}>
                {isRegister
                  ? 'Buat akun baru dengan peran default User.'
                  : 'Gunakan kredensial akun Admin atau User untuk masuk.'}
              </p>
            </div>

            {authError && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-sm flex items-start gap-2.5">
                <span className="font-bold">!</span>
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {isRegister && (
                <div>
                  <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={`w-full px-4 py-2.5 rounded-xl border focus:ring-1 focus:ring-emerald-500 focus:outline-none text-sm transition ${inputStyle}`}
                    placeholder="Contoh: Fikri Andarlan"
                  />
                </div>
              )}

              <div>
                <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`w-full px-4 py-2.5 rounded-xl border focus:ring-1 focus:ring-emerald-500 focus:outline-none text-sm transition ${inputStyle}`}
                  placeholder="nama@nexuscore.com"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`block text-xs font-semibold ${labelText}`}>Password</label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className={`text-xs ${mutedText} hover:text-emerald-500 cursor-pointer`}
                  >
                    {showPassword ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`w-full px-4 py-2.5 rounded-xl border focus:ring-1 focus:ring-emerald-500 focus:outline-none text-sm transition ${inputStyle}`}
                  placeholder="Minimal 6 karakter"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-sm text-white shadow-md transition cursor-pointer"
              >
                {authLoading
                  ? 'Memproses...'
                  : isRegister
                  ? 'Daftar Sekarang'
                  : 'Masuk ke Sistem'}
              </button>
            </form>

            {!isRegister && (
              <div
                className={`mt-6 pt-5 border-t ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div className={`text-xs ${mutedText} mb-2.5 font-medium`}>
                  Pengisian Cepat Kredensial Demo:
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('admin@nexuscore.com');
                      setPassword('Admin123!');
                    }}
                    className="px-3 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-500 text-xs font-semibold transition cursor-pointer"
                  >
                    Akun Admin Default
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('fikri@nexuscore.com');
                      setPassword('Password123!');
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                      isDark
                        ? 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-300'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                    }`}
                  >
                    Akun Staf (User)
                  </button>
                </div>
              </div>
            )}

            <div className={`mt-6 text-center text-xs ${mutedText}`}>
              {isRegister ? 'Sudah memiliki akun?' : 'Belum memiliki akun staf?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setAuthError('');
                }}
                className="text-emerald-500 font-semibold hover:underline cursor-pointer"
              >
                {isRegister ? 'Login di sini' : 'Buat akun baru'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const cartTotalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const userInitial = (user.full_name || 'U').trim().charAt(0).toUpperCase();

  // =========================================================================
  // HALAMAN UTAMA (AUTHENTICATED WORKSPACE)
  // =========================================================================
  return (
    <div className={`min-h-screen ${pageBg} flex flex-col`}>
      {/* Top Navbar Rapi & Sejajar (3 Zona Presisi) */}
      <header
        className={`border-b backdrop-blur-md sticky top-0 z-20 transition-colors ${
          isDark
            ? 'border-slate-800/90 bg-slate-900/90'
            : 'border-slate-200 bg-white/95 shadow-xs'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Zona 1: Brand Logo */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center font-extrabold text-base text-white shadow-sm">
              N
            </div>
            <div className="leading-tight">
              <div className="font-bold text-base tracking-tight">
                NexusCore<span className="text-emerald-500">ERP</span>
              </div>
              <div className={`text-[10px] ${mutedText} hidden sm:block`}>
                Inventory & Order System
              </div>
            </div>
          </div>

          {/* Zona 2: Navigasi Tab Terpusat */}
          <nav
            className={`flex items-center gap-1 p-1 rounded-xl border ${
              isDark
                ? 'bg-slate-950/90 border-slate-800'
                : 'bg-slate-100 border-slate-200'
            }`}
          >
            <button
              onClick={() => setActiveTab('catalog')}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Katalog & Checkout
            </button>
            <button
              onClick={() => {
                setActiveTab('orders');
                fetchOrders();
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Pesanan</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                  activeTab === 'orders'
                    ? 'bg-emerald-700 text-white'
                    : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {orders.length}
              </span>
            </button>
            {user.role === 'admin' && (
              <button
                onClick={() => setActiveTab('admin')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : isDark
                    ? 'text-amber-400 hover:bg-amber-500/10'
                    : 'text-amber-700 hover:bg-amber-500/10'
                }`}
              >
                Admin Gudang
              </button>
            )}
          </nav>

          {/* Zona 3: Utilitas & Profil User Sejajar Horizontal (h-9 seragam) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                isDark
                  ? 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
              }`}
            >
              <span>{isDark ? '☀' : '☾'}</span>
              <span className="hidden md:inline">{isDark ? 'Terang' : 'Gelap'}</span>
            </button>

            <a
              href="http://localhost:8081"
              target="_blank"
              rel="noreferrer"
              title="Buka Adminer Database Manager"
              className={`hidden lg:inline-flex h-9 px-3 rounded-xl border text-xs font-semibold items-center gap-1.5 transition ${
                isDark
                  ? 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
              }`}
            >
              <span>Adminer DB</span>
            </a>

            {/* Pill Profil User & Role Sejajar Horizontal */}
            <div
              className={`hidden sm:inline-flex h-9 items-center gap-2 pl-1.5 pr-2.5 rounded-xl border ${
                isDark
                  ? 'bg-slate-950/90 border-slate-800'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold ${
                  user.role === 'admin'
                    ? 'bg-amber-500/20 text-amber-500'
                    : 'bg-sky-500/20 text-sky-500'
                }`}
              >
                {userInitial}
              </span>
              <span className="text-xs font-semibold whitespace-nowrap">{user.full_name}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                  user.role === 'admin'
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                    : 'bg-sky-500/15 text-sky-500 border-sky-500/30'
                }`}
              >
                {user.role}
              </span>
            </div>

            <button
              onClick={handleLogout}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center transition cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-slate-300 hover:bg-rose-500/15 hover:border-rose-500/40 hover:text-rose-300'
                  : 'border-slate-300 text-slate-700 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-600'
              }`}
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 px-4 py-3 rounded-xl shadow-2xl text-sm font-medium z-50 border backdrop-blur-md flex items-center gap-2.5 ${
            toast.type === 'ok'
              ? isDark
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : isDark
              ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          <span className="font-bold">{toast.type === 'ok' ? '✓' : '!'}</span>
          <span>{toast.text}</span>
        </div>
      )}

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 flex-1">
        {/* =================================================================== */}
        {/* TAB 1: KATALOG PRODUK & CHECKOUT ACID                               */}
        {/* =================================================================== */}
        {activeTab === 'catalog' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
              <div className={`border rounded-2xl p-4 flex items-center justify-between ${cardBg}`}>
                <div>
                  <div className={`text-xs ${mutedText}`}>Total Produk Katalog</div>
                  <div className="text-2xl font-bold mt-0.5">{products.length} SKU</div>
                </div>
                <div
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold ${
                    isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {categories.length} Kategori
                </div>
              </div>

              <div className={`border rounded-2xl p-4 flex items-center justify-between ${cardBg}`}>
                <div>
                  <div className={`text-xs ${mutedText}`}>Total Stok Tersedia</div>
                  <div className="text-2xl font-bold text-emerald-500 mt-0.5">
                    {totalStockUnits} Unit
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-semibold text-emerald-500">
                  ACID Ready
                </div>
              </div>

              <div className={`border rounded-2xl p-4 flex items-center justify-between ${cardBg}`}>
                <div>
                  <div className={`text-xs ${mutedText}`}>Sumber Data Katalog</div>
                  <div className="text-lg font-bold mt-0.5">
                    {cacheHeader === 'HIT' ? 'Redis Memory Cache' : 'PostgreSQL Primary'}
                  </div>
                </div>
                {cacheHeader && (
                  <span
                    className={`text-xs px-3 py-1 rounded-full font-mono font-semibold border ${
                      cacheHeader === 'HIT'
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500'
                        : 'bg-sky-500/15 border-sky-500/30 text-sky-500'
                    }`}
                  >
                    X-Cache: {cacheHeader}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
              <div className="lg:col-span-2 space-y-5">
                <div className={`border rounded-2xl p-4 space-y-4 ${cardBg}`}>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === 'Enter' && fetchCatalog(searchQuery, selectedCategoryId)
                      }
                      placeholder="Cari berdasarkan nama perangkat atau kode SKU..."
                      className={`flex-1 px-4 py-2 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => fetchCatalog(searchQuery, selectedCategoryId)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition cursor-pointer"
                      >
                        Cari
                      </button>
                      {(searchQuery || selectedCategoryId !== 'ALL') && (
                        <button
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedCategoryId('ALL');
                            fetchCatalog('', 'ALL');
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                            isDark
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                              : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                          }`}
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        setSelectedCategoryId('ALL');
                        fetchCatalog(searchQuery, 'ALL');
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                        selectedCategoryId === 'ALL'
                          ? 'bg-emerald-600 text-white'
                          : isDark
                          ? 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200'
                          : 'bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua Kategori
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => {
                          setSelectedCategoryId(cat.id);
                          fetchCatalog(searchQuery, cat.id);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                          selectedCategoryId === cat.id
                            ? 'bg-emerald-600 text-white'
                            : isDark
                            ? 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200'
                            : 'bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                </div>

                {loadingCatalog ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className={`h-48 rounded-2xl border animate-pulse ${cardBg}`}
                      />
                    ))}
                  </div>
                ) : products.length === 0 ? (
                  <div className={`border rounded-2xl p-12 text-center ${cardBg}`}>
                    <div className="text-base font-semibold">Produk tidak ditemukan</div>
                    <p className={`text-xs ${mutedText} mt-1`}>
                      Coba ubah kata kunci pencarian atau pilih kategori lain.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
                    {products.map((prod) => {
                      const inCart = cart.find((c) => c.product.id === prod.id);
                      const isLowStock = prod.stock > 0 && prod.stock <= 5;
                      return (
                        <div
                          key={prod.id}
                          className={`border rounded-2xl p-5 flex flex-col justify-between transition ${cardBg} ${
                            isDark ? 'hover:border-slate-700' : 'hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span
                                className={`font-mono text-[11px] px-2 py-0.5 rounded border ${subCardBg}`}
                              >
                                {prod.sku}
                              </span>
                              <span className="text-xs text-emerald-500 font-semibold">
                                {prod.category_name || 'Umum'}
                              </span>
                            </div>
                            <h3 className="font-bold text-base leading-snug">{prod.name}</h3>
                            <p className={`text-xs ${mutedText} mt-1.5 line-clamp-2 leading-relaxed`}>
                              {prod.description || 'Tidak ada deskripsi perangkat.'}
                            </p>
                          </div>

                          <div
                            className={`mt-5 pt-4 border-t flex items-end justify-between gap-2 ${
                              isDark ? 'border-slate-800' : 'border-slate-200'
                            }`}
                          >
                            <div>
                              <div className={`text-xs ${mutedText}`}>Harga Satuan</div>
                              <div className="font-bold text-base text-emerald-500">
                                {formatRupiah(prod.price)}
                              </div>
                              <div className="text-xs mt-1 flex items-center gap-1.5">
                                <span className={mutedText}>Stok:</span>
                                <span
                                  className={`font-semibold ${
                                    prod.stock === 0
                                      ? 'text-rose-500'
                                      : isLowStock
                                      ? 'text-amber-500'
                                      : ''
                                  }`}
                                >
                                  {prod.stock} unit
                                </span>
                                {isLowStock && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-500 font-semibold">
                                    Terbatas
                                  </span>
                                )}
                              </div>
                            </div>

                            {inCart ? (
                              <div
                                className={`flex items-center gap-2 border rounded-xl p-1 ${subCardBg}`}
                              >
                                <button
                                  onClick={() => updateCartQuantity(prod, -1)}
                                  className={`w-7 h-7 rounded-lg font-bold text-sm cursor-pointer ${
                                    isDark
                                      ? 'bg-slate-800 hover:bg-slate-700'
                                      : 'bg-slate-200 hover:bg-slate-300'
                                  }`}
                                >
                                  -
                                </button>
                                <span className="text-xs font-bold w-5 text-center">
                                  {inCart.quantity}
                                </span>
                                <button
                                  onClick={() => updateCartQuantity(prod, 1)}
                                  className="w-7 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <button
                                disabled={prod.stock <= 0 || !prod.is_active}
                                onClick={() => updateCartQuantity(prod, 1)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold transition cursor-pointer"
                              >
                                {!prod.is_active
                                  ? 'Nonaktif'
                                  : prod.stock > 0
                                  ? '+ Tambah'
                                  : 'Stok Habis'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Keranjang Checkout ACID */}
              <div className={`border rounded-2xl p-6 h-fit sticky top-24 shadow-lg ${cardBg}`}>
                <div
                  className={`flex items-center justify-between pb-4 border-b ${
                    isDark ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <h3 className="font-bold text-lg">Keranjang Pesanan</h3>
                    <p className={`text-xs ${mutedText}`}>Transaksi atomic & row-level lock</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 text-xs font-bold">
                    {cartTotalItems} item
                  </span>
                </div>

                {cart.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className={`text-sm ${mutedText}`}>Keranjang masih kosong.</p>
                    <p className={`text-xs ${mutedText} mt-1 opacity-80`}>
                      Pilih produk di sebelah kiri untuk memulai pesanan.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                      {cart.map((item) => (
                        <div
                          key={item.product.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${subCardBg}`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-xs truncate">
                              {item.product.name}
                            </div>
                            <div className={`text-[11px] ${mutedText} mt-0.5`}>
                              {formatRupiah(item.product.price)} / unit
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => updateCartQuantity(item.product, -1)}
                              className={`w-6 h-6 rounded-md text-xs font-bold cursor-pointer ${
                                isDark
                                  ? 'bg-slate-800 hover:bg-slate-700'
                                  : 'bg-slate-200 hover:bg-slate-300'
                              }`}
                            >
                              -
                            </button>
                            <span className="text-xs font-bold w-5 text-center">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() => updateCartQuantity(item.product, 1)}
                              className={`w-6 h-6 rounded-md text-xs font-bold cursor-pointer ${
                                isDark
                                  ? 'bg-slate-800 hover:bg-slate-700'
                                  : 'bg-slate-200 hover:bg-slate-300'
                              }`}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div
                      className={`pt-3 border-t ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                      }`}
                    >
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Catatan Pengiriman / PO
                      </label>
                      <textarea
                        rows={2}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Contoh: Kirim ke Data Center Lt. 3..."
                        className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none ${inputStyle}`}
                      />
                    </div>

                    <div
                      className={`pt-3 border-t space-y-1.5 ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                      }`}
                    >
                      <div className={`flex items-center justify-between text-xs ${mutedText}`}>
                        <span>Total Kuantitas</span>
                        <span>{cartTotalItems} unit</span>
                      </div>
                      <div className="flex items-center justify-between text-base font-bold">
                        <span>Total Pembayaran</span>
                        <span className="text-emerald-500">{formatRupiah(cartTotal)}</span>
                      </div>
                    </div>

                    <button
                      onClick={handleCheckout}
                      disabled={checkoutLoading}
                      className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-sm text-white shadow-md transition cursor-pointer"
                    >
                      {checkoutLoading ? 'Memproses Transaksi...' : 'Proses Checkout (ACID)'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: MANAJEMEN PESANAN & DETAIL ITEM                              */}
        {/* =================================================================== */}
        {activeTab === 'orders' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">
                  {user.role === 'admin'
                    ? 'Manajemen Seluruh Pesanan (Admin)'
                    : 'Riwayat Pesanan Saya'}
                </h2>
                <p className={`text-xs ${mutedText} mt-0.5`}>
                  Klik "Detail Item" untuk melihat rincian SKU atau batalkan pesanan PENDING untuk memulihkan stok.
                </p>
              </div>
              <button
                onClick={fetchOrders}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${cardBg}`}
              >
                Muat Ulang Data
              </button>
            </div>

            <div className={`border rounded-2xl overflow-hidden ${cardBg}`}>
              {loadingOrders ? (
                <div className={`p-8 text-center text-sm ${mutedText}`}>
                  Memuat data pesanan...
                </div>
              ) : orders.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="text-base font-semibold">Belum ada pesanan</div>
                  <p className={`text-xs ${mutedText} mt-1`}>
                    Buat pesanan pertama Anda melalui tab Katalog & Checkout.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead className={`border-b text-xs uppercase ${tableHeaderBg}`}>
                      <tr>
                        <th className="px-5 py-3.5 font-semibold">Nomor Order</th>
                        <th className="px-5 py-3.5 font-semibold">Waktu Transaksi</th>
                        <th className="px-5 py-3.5 font-semibold">Total Tagihan</th>
                        <th className="px-5 py-3.5 font-semibold">Status</th>
                        <th className="px-5 py-3.5 font-semibold">Catatan</th>
                        <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${tableRowHover}`}>
                      {orders.map((ord) => (
                        <tr key={ord.id} className="transition">
                          <td className="px-5 py-4 align-middle font-mono text-xs font-semibold">
                            {ord.order_number}
                          </td>
                          <td className={`px-5 py-4 align-middle text-xs ${mutedText}`}>
                            {formatDate(ord.created_at)}
                          </td>
                          <td className="px-5 py-4 align-middle font-bold text-emerald-500">
                            {formatRupiah(ord.total_amount)}
                          </td>
                          <td className="px-5 py-4 align-middle">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                statusStyles[ord.status]
                              }`}
                            >
                              {ord.status}
                            </span>
                          </td>
                          <td className={`px-5 py-4 align-middle text-xs max-w-xs truncate ${mutedText}`}>
                            {ord.notes || '-'}
                          </td>
                          <td className="px-5 py-4 align-middle">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => fetchOrderDetail(ord.id)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                  isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                                }`}
                              >
                                Detail Item
                              </button>

                              {ord.status === 'PENDING' && (
                                <button
                                  onClick={() => handleCancelOrder(ord.id)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-500 text-xs font-semibold cursor-pointer"
                                >
                                  Batalkan
                                </button>
                              )}

                              {user.role === 'admin' &&
                                ord.status !== 'CANCELLED' &&
                                ord.status !== 'COMPLETED' && (
                                  <select
                                    value={ord.status}
                                    onChange={(e) => handleUpdateOrderStatus(ord.id, e.target.value)}
                                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none ${inputStyle}`}
                                  >
                                    <option value="PENDING" disabled>
                                      Ubah Status...
                                    </option>
                                    <option value="PAID">PAID</option>
                                    <option value="SHIPPED">SHIPPED</option>
                                    <option value="COMPLETED">COMPLETED</option>
                                    <option value="CANCELLED">CANCELLED</option>
                                  </select>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {selectedOrder && (
              <div className="fixed inset-0 bg-black/65 backdrop-blur-xs z-40 flex items-center justify-center p-4">
                <div className={`border rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 ${cardBg}`}>
                  <div
                    className={`flex items-start justify-between border-b pb-4 ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <span className="text-xs font-mono font-semibold text-emerald-500">
                        {selectedOrder.order_number}
                      </span>
                      <h3 className="text-lg font-bold mt-0.5">Rincian Item Pesanan</h3>
                      <p className={`text-xs ${mutedText} mt-0.5`}>
                        Dibuat pada {formatDate(selectedOrder.created_at)}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedOrder(null)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      Tutup ✕
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {(selectedOrder.items || []).map((item) => (
                      <div
                        key={item.id}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 ${subCardBg}`}
                      >
                        <div>
                          <div className={`text-xs font-mono ${mutedText}`}>{item.product_sku}</div>
                          <div className="font-semibold text-sm">{item.product_name}</div>
                          <div className={`text-xs ${mutedText} mt-0.5`}>
                            {item.quantity} unit × {formatRupiah(item.unit_price)}
                          </div>
                        </div>
                        <div className="font-bold text-sm text-emerald-500">
                          {formatRupiah(item.subtotal)}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className={`pt-4 border-t flex items-center justify-between ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${
                        statusStyles[selectedOrder.status]
                      }`}
                    >
                      Status: {selectedOrder.status}
                    </span>
                    <div className="text-right">
                      <div className={`text-xs ${mutedText}`}>Total Keseluruhan</div>
                      <div className="text-lg font-extrabold text-emerald-500">
                        {formatRupiah(selectedOrder.total_amount)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 3: ADMIN GUDANG & INVENTARIS                                    */}
        {/* =================================================================== */}
        {activeTab === 'admin' && user.role === 'admin' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Kolom Kiri: Tambah Kategori Baru */}
              <form
                onSubmit={handleCreateCategory}
                className={`border rounded-2xl p-6 flex flex-col justify-between ${cardBg}`}
              >
                <div className="space-y-4">
                  <div
                    className={`pb-3 border-b ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
                      Master Data Kategori
                    </span>
                    <h3 className="font-bold text-lg mt-0.5">Tambah Kategori Baru</h3>
                    <p className={`text-xs ${mutedText} mt-0.5`}>
                      Kelompokkan perangkat atau barang berdasarkan lini produk gudang.
                    </p>
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Nama Kategori
                    </label>
                    <input
                      type="text"
                      required
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Contoh: Storage & NAS Systems"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Deskripsi Kategori
                    </label>
                    <textarea
                      rows={4}
                      value={newCatDesc}
                      onChange={(e) => setNewCatDesc(e.target.value)}
                      placeholder="Tuliskan keterangan singkat mengenai kelompok perangkat dalam kategori ini..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                  </div>

                  <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                    <div className={`text-xs font-semibold ${labelText} mb-2`}>
                      Kategori Aktif ({categories.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map((c) => (
                        <span
                          key={c.id}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                            isDark
                              ? 'bg-slate-900 border-slate-700 text-slate-300'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          {c.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-6">
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-sm font-semibold text-white shadow-sm transition cursor-pointer"
                  >
                    Simpan Kategori
                  </button>
                </div>
              </form>

              {/* Kolom Kanan: Tambah Produk & Stok Awal */}
              <form
                onSubmit={handleCreateProduct}
                className={`border rounded-2xl p-6 flex flex-col justify-between ${cardBg}`}
              >
                <div className="space-y-4">
                  <div
                    className={`pb-3 border-b ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-500">
                      Inventaris Masuk
                    </span>
                    <h3 className="font-bold text-lg mt-0.5">Tambah Produk & Stok Awal</h3>
                    <p className={`text-xs ${mutedText} mt-0.5`}>
                      Otomatis mencatat mutasi stok awal (IN) dan menyegarkan cache Redis.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Kode SKU
                      </label>
                      <input
                        type="text"
                        required
                        value={prodSku}
                        onChange={(e) => setProdSku(e.target.value)}
                        placeholder="Contoh: NAS-SYN-RS2423"
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono focus:outline-none ${inputStyle}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Kategori
                      </label>
                      <select
                        value={prodCatId}
                        onChange={(e) => setProdCatId(e.target.value ? Number(e.target.value) : '')}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                      >
                        <option value="">-- Pilih Kategori --</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Nama Produk
                    </label>
                    <input
                      type="text"
                      required
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="Contoh: Synology RackStation RS2423+"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Spesifikasi / Deskripsi
                    </label>
                    <input
                      type="text"
                      value={prodDesc}
                      onChange={(e) => setProdDesc(e.target.value)}
                      placeholder="Spesifikasi teknis perangkat"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Harga Satuan (IDR)
                      </label>
                      <div className="relative">
                        <span
                          className={`absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold ${mutedText}`}
                        >
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          value={prodPriceDisplay}
                          onChange={(e) =>
                            setProdPriceDisplay(formatThousandsInput(e.target.value))
                          }
                          placeholder="100.000"
                          className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none ${inputStyle}`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Stok Awal (Unit)
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={prodStock}
                        onChange={(e) => setProdStock(e.target.value ? Number(e.target.value) : '')}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-6">
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white shadow-sm transition cursor-pointer"
                  >
                    Simpan Produk ke Gudang
                  </button>
                </div>
              </form>
            </div>

            {/* Tabel Manajemen Produk Aktif */}
            <div className={`border rounded-2xl overflow-hidden ${cardBg}`}>
              <div
                className={`p-5 border-b flex flex-wrap items-center justify-between gap-3 ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div>
                  <h3 className="font-bold text-base">Daftar Inventaris Produk</h3>
                  <p className={`text-xs ${mutedText}`}>
                    Klik "Edit" untuk memperbarui harga, stok, atau status aktif produk secara real-time.
                  </p>
                </div>
                <input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Filter SKU / nama produk..."
                  className={`px-3.5 py-2 rounded-xl border text-xs w-64 focus:outline-none ${inputStyle}`}
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead className={`border-b text-xs uppercase ${tableHeaderBg}`}>
                    <tr>
                      <th className="px-5 py-3.5 font-semibold">SKU</th>
                      <th className="px-5 py-3.5 font-semibold">Nama Produk</th>
                      <th className="px-5 py-3.5 font-semibold">Kategori</th>
                      <th className="px-5 py-3.5 font-semibold text-right">Harga Satuan</th>
                      <th className="px-5 py-3.5 font-semibold text-center">Stok</th>
                      <th className="px-5 py-3.5 font-semibold text-center">Status</th>
                      <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${tableRowHover}`}>
                    {filteredAdminProducts.map((p) => (
                      <tr key={p.id} className="transition">
                        <td className="px-5 py-4 align-middle font-mono text-xs font-semibold">
                          {p.sku}
                        </td>
                        <td className="px-5 py-4 align-middle">
                          <div className="font-semibold">{p.name}</div>
                          {p.description && (
                            <div className={`text-xs ${mutedText} truncate max-w-xs`}>
                              {p.description}
                            </div>
                          )}
                        </td>
                        <td className={`px-5 py-4 align-middle text-xs ${mutedText}`}>
                          {p.category_name || '-'}
                        </td>
                        <td className="px-5 py-4 align-middle text-right font-bold text-emerald-500">
                          {formatRupiah(p.price)}
                        </td>
                        <td className="px-5 py-4 align-middle text-center font-bold">
                          {p.stock}
                        </td>
                        <td className="px-5 py-4 align-middle text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              p.is_active
                                ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                                : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                            }`}
                          >
                            {p.is_active ? 'AKTIF' : 'NONAKTIF'}
                          </span>
                        </td>
                        <td className="px-5 py-4 align-middle">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-500 text-xs font-semibold cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p.id, p.name)}
                              className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-500 text-xs font-semibold cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Edit Produk (PUT /api/v1/products/{id}) */}
            {editingProduct && (
              <div className="fixed inset-0 bg-black/65 backdrop-blur-xs z-40 flex items-center justify-center p-4">
                <form
                  onSubmit={handleUpdateProductSubmit}
                  className={`border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 ${cardBg}`}
                >
                  <div
                    className={`flex items-start justify-between border-b pb-4 ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <span className="text-xs font-mono font-bold text-sky-500">
                        SKU: {editingProduct.sku}
                      </span>
                      <h3 className="text-lg font-bold mt-0.5">Edit Produk Inventaris</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingProduct(null)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      Tutup ✕
                    </button>
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Kategori
                    </label>
                    <select
                      value={editCatId}
                      onChange={(e) => setEditCatId(e.target.value ? Number(e.target.value) : '')}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    >
                      <option value="">-- Tanpa Kategori --</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Nama Produk
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                      Deskripsi
                    </label>
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Harga Satuan (IDR)
                      </label>
                      <div className="relative">
                        <span
                          className={`absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold ${mutedText}`}
                        >
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          value={editPriceDisplay}
                          onChange={(e) =>
                            setEditPriceDisplay(formatThousandsInput(e.target.value))
                          }
                          className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none ${inputStyle}`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={`block text-xs font-semibold ${labelText} mb-1.5`}>
                        Stok Gudang (Unit)
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={editStock}
                        onChange={(e) => setEditStock(Number(e.target.value))}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${inputStyle}`}
                      />
                    </div>
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border flex items-center justify-between ${subCardBg}`}
                  >
                    <div>
                      <div className="text-xs font-semibold">Status Ketersediaan Produk</div>
                      <div className={`text-[11px] ${mutedText}`}>
                        Produk nonaktif tidak dapat dipesan di halaman katalog.
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editIsActive}
                        onChange={(e) => setEditIsActive(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                      <span className="text-xs font-bold">
                        {editIsActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </label>
                  </div>

                  <div
                    className={`pt-3 border-t flex items-center justify-end gap-2.5 ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setEditingProduct(null)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        isDark
                          ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                          : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                      }`}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={editSubmitting}
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold shadow-sm cursor-pointer"
                    >
                      {editSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;