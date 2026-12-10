import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from './api';
import type { Category, Order, Product, User } from './types';

const STATUS_STYLES: Record<Order['status'], string> = {
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  PAID: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  SHIPPED: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  COMPLETED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  CANCELLED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('nexus_token'));
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('nexus_user');
    return saved ? JSON.parse(saved) : null;
  });

  // Auth State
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

  // Admin Form State
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState<number | ''>(15000000);
  const [prodStock, setProdStock] = useState<number | ''>(10);
  const [prodCatId, setProdCatId] = useState<number | ''>('');
  const [adminSearch, setAdminSearch] = useState('');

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
            price: Number(prodPrice),
            stock: Number(prodStock),
          }),
        },
        token
      );
      setProdSku('');
      setProdName('');
      setProdDesc('');
      notify('ok', 'Produk baru tersimpan & cache Redis di-invalidate.');
      fetchCatalog();
    } catch (err: unknown) {
      notify('err', err instanceof Error ? err.message : 'Gagal menambahkan produk');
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

  // =========================================================================
  // HALAMAN 1: LOGIN & REGISTER (SPLIT ENTERPRISE PORTAL)
  // =========================================================================
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 grid grid-cols-1 lg:grid-cols-12">
        {/* Panel Kiri: Informasi Arsitektur Sistem */}
        <div className="hidden lg:flex lg:col-span-6 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 border-r border-slate-800/80 p-12 flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Enterprise Resource & Order Engine
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight mt-6 leading-tight">
              NexusCore <span className="text-emerald-400">ERP</span>
            </h1>
            <p className="text-slate-400 mt-4 text-base leading-relaxed max-w-lg">
              Sistem manajemen inventaris dan transaksi pesanan real-time dengan penguncian stok tingkat baris database dan caching berkecepatan tinggi.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 my-8">
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="text-emerald-400 font-mono text-xs font-semibold">ACID LOCKING</div>
              <div className="text-sm font-semibold text-slate-200 mt-1">Zero Race-Condition</div>
              <p className="text-xs text-slate-400 mt-1">
                PostgreSQL <code className="text-slate-300">SELECT FOR UPDATE</code> menjamin stok tidak pernah minus saat checkout bersamaan.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="text-sky-400 font-mono text-xs font-semibold">REDIS CACHE-ASIDE</div>
              <div className="text-sm font-semibold text-slate-200 mt-1">Sub-Millisecond Read</div>
              <p className="text-xs text-slate-400 mt-1">
                Katalog produk otomatis ter-cache di Redis dan ter-invalidate saat stok berubah.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="text-amber-400 font-mono text-xs font-semibold">JWT + RBAC</div>
              <div className="text-sm font-semibold text-slate-200 mt-1">Role Access Control</div>
              <p className="text-xs text-slate-400 mt-1">
                Pemisahan hak akses ketat antara Administrator Gudang dan Staf/Pengguna.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="text-indigo-400 font-mono text-xs font-semibold">AUDIT TRAIL</div>
              <div className="text-sm font-semibold text-slate-200 mt-1">Stock Ledger</div>
              <p className="text-xs text-slate-400 mt-1">
                Setiap mutasi stok (<code className="text-slate-300">IN</code>, <code className="text-slate-300">OUT</code>, <code className="text-slate-300">RETURN</code>) tercatat permanen.
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Go 1.25 • PostgreSQL 16 • Redis • React TypeScript</span>
            <a
              href="http://localhost:8081"
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-emerald-400 transition"
            >
              Buka Adminer DB →
            </a>
          </div>
        </div>

        {/* Panel Kanan: Form Login / Register */}
        <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-8 shadow-2xl">
            <div className="mb-6">
              <span className="lg:hidden text-xs font-bold uppercase tracking-wider text-emerald-400">
                NexusCore ERP
              </span>
              <h2 className="text-2xl font-bold mt-1">
                {isRegister ? 'Registrasi Akun Staf' : 'Masuk ke Dashboard'}
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                {isRegister
                  ? 'Buat akun baru dengan peran default User.'
                  : 'Gunakan kredensial akun Admin atau User untuk masuk.'}
              </p>
            </div>

            {authError && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-start gap-2.5">
                <span className="font-bold">!</span>
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {isRegister && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none text-sm transition"
                    placeholder="Contoh: Fikri Andarlan"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none text-sm transition"
                  placeholder="nama@nexuscore.com"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">Password</label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-xs text-slate-400 hover:text-emerald-400 cursor-pointer"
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
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none text-sm transition"
                  placeholder="Minimal 6 karakter"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-sm text-white shadow-lg shadow-emerald-950/50 transition cursor-pointer"
              >
                {authLoading
                  ? 'Memproses...'
                  : isRegister
                  ? 'Daftar Sekarang'
                  : 'Masuk ke Sistem'}
              </button>
            </form>

            {!isRegister && (
              <div className="mt-6 pt-5 border-t border-slate-800/80">
                <div className="text-xs text-slate-400 mb-2.5 font-medium">
                  Pengisian Cepat Kredensial Demo:
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('admin@nexuscore.com');
                      setPassword('Admin123!');
                    }}
                    className="px-3 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-medium transition cursor-pointer"
                  >
                    Akun Admin Default
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('fikri@nexuscore.com');
                      setPassword('Password123!');
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
                  >
                    Akun Staf (User)
                  </button>
                </div>
              </div>
            )}

            <div className="mt-6 text-center text-xs text-slate-400">
              {isRegister ? 'Sudah memiliki akun?' : 'Belum memiliki akun staf?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setAuthError('');
                }}
                className="text-emerald-400 font-semibold hover:underline cursor-pointer"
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

  // =========================================================================
  // HALAMAN UTAMA (AUTHENTICATED WORKSPACE)
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/90 bg-slate-900/85 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center font-extrabold text-sm text-white shadow">
                N
              </div>
              <span className="font-bold text-lg tracking-tight">
                NexusCore<span className="text-emerald-400">ERP</span>
              </span>
            </div>

            <nav className="flex items-center gap-1.5 bg-slate-950/80 p-1 rounded-xl border border-slate-800/80">
              <button
                onClick={() => setActiveTab('catalog')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                  activeTab === 'catalog'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Katalog & Checkout
              </button>
              <button
                onClick={() => {
                  setActiveTab('orders');
                  fetchOrders();
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'orders'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <span>Pesanan</span>
                <span className="px-1.5 py-0.2 rounded-full text-[11px] bg-slate-800 text-slate-200">
                  {orders.length}
                </span>
              </button>
              {user.role === 'admin' && (
                <button
                  onClick={() => setActiveTab('admin')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                    activeTab === 'admin'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-amber-400/90 hover:bg-amber-500/10'
                  }`}
                >
                  Admin Gudang
                </button>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="http://localhost:8081"
              target="_blank"
              rel="noreferrer"
              title="Buka Adminer Database Manager"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 text-xs text-slate-300 transition"
            >
              <span>DB Adminer</span>
            </a>

            <div className="text-right hidden sm:block pl-2 border-l border-slate-800">
              <div className="text-xs font-semibold text-slate-100">{user.full_name}</div>
              <div className="mt-0.5">
                <span
                  className={`inline-block px-2 py-0.2 rounded text-[10px] font-bold uppercase tracking-wider ${
                    user.role === 'admin'
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                  }`}
                >
                  {user.role}
                </span>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-rose-500/10 hover:border-rose-500/40 hover:text-rose-300 text-xs font-medium transition cursor-pointer"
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
              ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
              : 'bg-rose-950/90 border-rose-500/50 text-rose-200'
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
            {/* Baris Ringkasan Metrik */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-400">Total Produk Katalog</div>
                  <div className="text-2xl font-bold mt-0.5">{products.length} SKU</div>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-mono text-slate-300">
                  {categories.length} Kategori
                </div>
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-400">Total Stok Tersedia</div>
                  <div className="text-2xl font-bold text-emerald-400 mt-0.5">
                    {totalStockUnits} Unit
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300">
                  ACID Ready
                </div>
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-400">Sumber Data Katalog</div>
                  <div className="text-lg font-bold mt-0.5">
                    {cacheHeader === 'HIT' ? 'Redis Memory Cache' : 'PostgreSQL Primary'}
                  </div>
                </div>
                {cacheHeader && (
                  <span
                    className={`text-xs px-3 py-1 rounded-full font-mono font-semibold border ${
                      cacheHeader === 'HIT'
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                    }`}
                  >
                    X-Cache: {cacheHeader}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Kolom Kiri: Filter & Daftar Kartu Produk */}
              <div className="lg:col-span-2 space-y-5">
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && fetchCatalog(searchQuery, selectedCategoryId)}
                      placeholder="Cari berdasarkan nama perangkat atau kode SKU..."
                      className="flex-1 px-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => fetchCatalog(searchQuery, selectedCategoryId)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-medium transition cursor-pointer"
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
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Pill Filter Kategori */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        setSelectedCategoryId('ALL');
                        fetchCatalog(searchQuery, 'ALL');
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                        selectedCategoryId === 'ALL'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200'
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
                        className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                          selectedCategoryId === cat.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200'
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
                        className="h-48 rounded-2xl bg-slate-900/60 border border-slate-800/60 animate-pulse"
                      />
                    ))}
                  </div>
                ) : products.length === 0 ? (
                  <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center">
                    <div className="text-base font-semibold text-slate-300">
                      Produk tidak ditemukan
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Coba ubah kata kunci pencarian atau pilih kategori lain.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {products.map((prod) => {
                      const inCart = cart.find((c) => c.product.id === prod.id);
                      const isLowStock = prod.stock > 0 && prod.stock <= 5;
                      return (
                        <div
                          key={prod.id}
                          className="bg-slate-900 border border-slate-800/90 hover:border-slate-700 rounded-2xl p-5 flex flex-col justify-between transition shadow-sm"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
                                {prod.sku}
                              </span>
                              <span className="text-xs text-emerald-400/90 font-medium">
                                {prod.category_name || 'Umum'}
                              </span>
                            </div>
                            <h3 className="font-bold text-base text-white leading-snug">
                              {prod.name}
                            </h3>
                            <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                              {prod.description || 'Tidak ada deskripsi perangkat.'}
                            </p>
                          </div>

                          <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-end justify-between gap-2">
                            <div>
                              <div className="text-xs text-slate-400">Harga Satuan</div>
                              <div className="font-bold text-base text-emerald-400">
                                {formatRupiah(prod.price)}
                              </div>
                              <div className="text-xs mt-1 flex items-center gap-1.5">
                                <span className="text-slate-400">Stok:</span>
                                <span
                                  className={`font-semibold ${
                                    prod.stock === 0
                                      ? 'text-rose-400'
                                      : isLowStock
                                      ? 'text-amber-400'
                                      : 'text-slate-200'
                                  }`}
                                >
                                  {prod.stock} unit
                                </span>
                                {isLowStock && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300">
                                    Terbatas
                                  </span>
                                )}
                              </div>
                            </div>

                            {inCart ? (
                              <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-xl p-1">
                                <button
                                  onClick={() => updateCartQuantity(prod, -1)}
                                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 font-bold text-sm cursor-pointer"
                                >
                                  -
                                </button>
                                <span className="text-xs font-bold w-5 text-center">
                                  {inCart.quantity}
                                </span>
                                <button
                                  onClick={() => updateCartQuantity(prod, 1)}
                                  className="w-7 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold text-sm cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <button
                                disabled={prod.stock <= 0}
                                onClick={() => updateCartQuantity(prod, 1)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold transition cursor-pointer"
                              >
                                {prod.stock > 0 ? '+ Tambah' : 'Stok Habis'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Kolom Kanan: Keranjang Checkout ACID */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 h-fit sticky top-24 shadow-xl">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                  <div>
                    <h3 className="font-bold text-lg">Keranjang Pesanan</h3>
                    <p className="text-xs text-slate-400">Transaksi atomic & row-level lock</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-bold">
                    {cartTotalItems} item
                  </span>
                </div>

                {cart.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm text-slate-400">Keranjang masih kosong.</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Pilih produk di sebelah kiri untuk memulai pesanan.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                      {cart.map((item) => (
                        <div
                          key={item.product.id}
                          className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/90 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-xs text-slate-100 truncate">
                              {item.product.name}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {formatRupiah(item.product.price)} / unit
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => updateCartQuantity(item.product, -1)}
                              className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <span className="text-xs font-bold w-5 text-center">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() => updateCartQuantity(item.product, 1)}
                              className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-slate-800">
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Catatan Pengiriman / PO
                      </label>
                      <textarea
                        rows={2}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Contoh: Kirim ke Data Center Lt. 3..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="pt-3 border-t border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Total Kuantitas</span>
                        <span>{cartTotalItems} unit</span>
                      </div>
                      <div className="flex items-center justify-between text-base font-bold">
                        <span>Total Pembayaran</span>
                        <span className="text-emerald-400">{formatRupiah(cartTotal)}</span>
                      </div>
                    </div>

                    <button
                      onClick={handleCheckout}
                      disabled={checkoutLoading}
                      className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-sm text-white shadow-lg shadow-emerald-950/50 transition cursor-pointer"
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
                <p className="text-xs text-slate-400 mt-0.5">
                  Klik "Detail Item" untuk melihat rincian SKU atau batalkan pesanan PENDING untuk memulihkan stok.
                </p>
              </div>
              <button
                onClick={fetchOrders}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium cursor-pointer"
              >
                Muat Ulang Data
              </button>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
              {loadingOrders ? (
                <div className="p-8 text-center text-sm text-slate-400">Memuat data pesanan...</div>
              ) : orders.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="text-base font-semibold text-slate-300">Belum ada pesanan</div>
                  <p className="text-xs text-slate-400 mt-1">
                    Buat pesanan pertama Anda melalui tab Katalog & Checkout.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-950/70 border-b border-slate-800 text-xs uppercase text-slate-400">
                      <tr>
                        <th className="p-4">Nomor Order</th>
                        <th className="p-4">Waktu Transaksi</th>
                        <th className="p-4">Total Tagihan</th>
                        <th className="p-4">Status</th>
                        <th className="p-4">Catatan</th>
                        <th className="p-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {orders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-slate-800/30 transition">
                          <td className="p-4 font-mono text-xs font-semibold text-slate-200">
                            {ord.order_number}
                          </td>
                          <td className="p-4 text-xs text-slate-400">
                            {formatDate(ord.created_at)}
                          </td>
                          <td className="p-4 font-bold text-emerald-400">
                            {formatRupiah(ord.total_amount)}
                          </td>
                          <td className="p-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                STATUS_STYLES[ord.status]
                              }`}
                            >
                              {ord.status}
                            </span>
                          </td>
                          <td className="p-4 text-slate-400 text-xs max-w-xs truncate">
                            {ord.notes || '-'}
                          </td>
                          <td className="p-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => fetchOrderDetail(ord.id)}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                              >
                                Detail Item
                              </button>

                              {ord.status === 'PENDING' && (
                                <button
                                  onClick={() => handleCancelOrder(ord.id)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer"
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
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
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

            {/* Modal Rincian Item Pesanan */}
            {selectedOrder && (
              <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 flex items-center justify-center p-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5">
                  <div className="flex items-start justify-between border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs font-mono text-emerald-400">
                        {selectedOrder.order_number}
                      </span>
                      <h3 className="text-lg font-bold mt-0.5">Rincian Item Pesanan</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Dibuat pada {formatDate(selectedOrder.created_at)}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedOrder(null)}
                      className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
                    >
                      Tutup ✕
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {(selectedOrder.items || []).map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="text-xs font-mono text-slate-400">{item.product_sku}</div>
                          <div className="font-semibold text-sm text-slate-100">
                            {item.product_name}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {item.quantity} unit × {formatRupiah(item.unit_price)}
                          </div>
                        </div>
                        <div className="font-bold text-sm text-emerald-400">
                          {formatRupiah(item.subtotal)}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${
                        STATUS_STYLES[selectedOrder.status]
                      }`}
                    >
                      Status: {selectedOrder.status}
                    </span>
                    <div className="text-right">
                      <div className="text-xs text-slate-400">Total Keseluruhan</div>
                      <div className="text-lg font-extrabold text-emerald-400">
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
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Form Tambah Kategori */}
              <form
                onSubmit={handleCreateCategory}
                className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 h-fit"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Master Data
                  </span>
                  <h3 className="font-bold text-lg mt-0.5">Tambah Kategori Baru</h3>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Nama Kategori
                  </label>
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Contoh: Storage & NAS Systems"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Deskripsi</label>
                  <input
                    type="text"
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Keterangan singkat kategori"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-sm font-semibold text-white transition cursor-pointer"
                >
                  Simpan Kategori
                </button>
              </form>

              {/* Form Tambah Produk */}
              <form
                onSubmit={handleCreateProduct}
                className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Inventaris Masuk
                  </span>
                  <h3 className="font-bold text-lg mt-0.5">Tambah Produk & Stok Awal</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Kode SKU</label>
                    <input
                      type="text"
                      required
                      value={prodSku}
                      onChange={(e) => setProdSku(e.target.value)}
                      placeholder="Contoh: NAS-SYN-RS2423"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Kategori</label>
                    <select
                      value={prodCatId}
                      onChange={(e) => setProdCatId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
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
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Nama Produk
                  </label>
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Contoh: Synology RackStation RS2423+"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Spesifikasi / Deskripsi
                  </label>
                  <input
                    type="text"
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    placeholder="Spesifikasi teknis perangkat"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Harga Satuan (IDR)
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Stok Awal (Unit)
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={prodStock}
                      onChange={(e) => setProdStock(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition cursor-pointer"
                >
                  Simpan Produk ke Gudang
                </button>
              </form>
            </div>

            {/* Tabel Manajemen Produk Aktif */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-base">Daftar Inventaris Produk</h3>
                  <p className="text-xs text-slate-400">
                    Menghapus atau menambah produk otomatis memperbarui cache katalog Redis.
                  </p>
                </div>
                <input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Filter SKU / nama..."
                  className="px-3.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-950/70 border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="p-4">SKU</th>
                      <th className="p-4">Nama Produk</th>
                      <th className="p-4">Kategori</th>
                      <th className="p-4">Harga</th>
                      <th className="p-4">Stok</th>
                      <th className="p-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredAdminProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/30 transition">
                        <td className="p-4 font-mono text-xs text-slate-300">{p.sku}</td>
                        <td className="p-4 font-medium text-slate-100">{p.name}</td>
                        <td className="p-4 text-xs text-slate-400">{p.category_name || '-'}</td>
                        <td className="p-4 font-semibold text-emerald-400">
                          {formatRupiah(p.price)}
                        </td>
                        <td className="p-4 font-bold">{p.stock}</td>
                        <td className="p-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id, p.name)}
                            className="px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;