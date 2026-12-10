import React, { useEffect, useState } from 'react';
import { apiRequest } from './api';
import type { Category, Order, Product, User } from './types';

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
  const [authError, setAuthError] = useState('');

  // App State
  const [activeTab, setActiveTab] = useState<'catalog' | 'orders' | 'admin'>('catalog');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cacheHeader, setCacheHeader] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin Form State
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState(100000);
  const [prodStock, setProdStock] = useState(10);
  const [prodCatId, setProdCatId] = useState<number | ''>('');

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const formatRupiah = (val: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);

  const fetchCatalog = async (search = searchQuery) => {
    try {
      const qs = search ? `?search=${encodeURIComponent(search)}` : '';
      const [prodRes, catRes] = await Promise.all([
        apiRequest<Product[]>(`/products${qs}`),
        apiRequest<Category[]>('/categories'),
      ]);
      setProducts(prodRes.payload || []);
      setCacheHeader(prodRes.cacheStatus || null);
      setCategories(catRes.payload || []);
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const fetchOrders = async () => {
    if (!token) return;
    try {
      const res = await apiRequest<Order[]>('/orders', {}, token);
      setOrders(res.payload || []);
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  useEffect(() => {
    if (token) {
      fetchCatalog('');
      fetchOrders();
    }
  }, [token]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      if (isRegister) {
        await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ full_name: fullName, email, password }),
        });
        notify('ok', 'Registrasi berhasil! Silakan login.');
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
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('nexus_token');
    localStorage.removeItem('nexus_user');
    setToken(null);
    setUser(null);
    setCart([]);
  };

  const addToCart = (product: Product) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleCheckout = async () => {
    if (!token || cart.length === 0) return;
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
      notify('ok', 'Order berhasil dibuat & stok otomatis terpotong!');
      await Promise.all([fetchCatalog(), fetchOrders()]);
      setActiveTab('orders');
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    try {
      await apiRequest(`/orders/${orderId}/cancel`, { method: 'PATCH' }, token);
      notify('ok', 'Pesanan dibatalkan & stok dikembalikan ke inventaris!');
      await Promise.all([fetchCatalog(), fetchOrders()]);
    } catch (err: any) {
      notify('err', err.message);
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
      notify('ok', `Status pesanan diubah menjadi ${status}`);
      await Promise.all([fetchCatalog(), fetchOrders()]);
    } catch (err: any) {
      notify('err', err.message);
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
      notify('ok', 'Kategori berhasil ditambahkan');
      fetchCatalog();
    } catch (err: any) {
      notify('err', err.message);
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
      notify('ok', 'Produk baru ditambahkan & cache Redis diperbarui');
      fetchCatalog();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!token) return;
    try {
      await apiRequest(`/products/${id}`, { method: 'DELETE' }, token);
      notify('ok', 'Produk berhasil dihapus');
      fetchCatalog();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  // --- LOGIN / REGISTER SCREEN ---
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="mb-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              NexusCore Enterprise
            </span>
            <h1 className="text-2xl font-bold mt-1">
              {isRegister ? 'Buat Akun Baru' : 'Order & Inventory Portal'}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Terhubung ke Go + PostgreSQL ACID + Redis Cache
            </p>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm"
                  placeholder="Fikri Andarlan"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold text-sm transition cursor-pointer"
            >
              {isRegister ? 'Daftar Akun' : 'Masuk ke Sistem'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-xs text-slate-400">
            <button
              type="button"
              onClick={() => setIsRegister(!isRegister)}
              className="text-emerald-400 hover:underline cursor-pointer"
            >
              {isRegister ? 'Sudah punya akun? Login' : 'Belum punya akun? Register'}
            </button>
            {!isRegister && (
              <button
                type="button"
                onClick={() => {
                  setEmail('fikri@nexuscore.com');
                  setPassword('Password123!');
                }}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Isi Akun User
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Navbar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <span className="font-bold text-lg tracking-tight text-emerald-400">
              NexusCore<span className="text-slate-200">ERP</span>
            </span>
            <nav className="flex gap-2">
              <button
                onClick={() => setActiveTab('catalog')}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
                  activeTab === 'catalog' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Katalog & Checkout
              </button>
              <button
                onClick={() => {
                  setActiveTab('orders');
                  fetchOrders();
                }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
                  activeTab === 'orders' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Pesanan ({orders.length})
              </button>
              {user.role === 'admin' && (
                <button
                  onClick={() => setActiveTab('admin')}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
                    activeTab === 'admin' ? 'bg-amber-600 text-white' : 'text-amber-400 hover:bg-amber-500/10'
                  }`}
                >
                  Admin Gudang
                </button>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-medium">{user.full_name}</div>
              <div className="text-xs text-slate-400 uppercase">{user.role}</div>
            </div>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium z-50 border ${
            toast.type === 'ok'
              ? 'bg-emerald-950 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950 border-red-500/40 text-red-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* TAB 1: KATALOG & CHECKOUT */}
        {activeTab === 'catalog' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-bold">Katalog Produk</h2>
                  {cacheHeader && (
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-mono border ${
                        cacheHeader === 'HIT'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                      }`}
                    >
                      Redis X-Cache: {cacheHeader}
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama atau SKU..."
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    onClick={() => fetchCatalog(searchQuery)}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm cursor-pointer"
                  >
                    Cari
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {products.map((prod) => (
                  <div
                    key={prod.id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                        <span className="font-mono">{prod.sku}</span>
                        <span>{prod.category_name || 'Umum'}</span>
                      </div>
                      <h3 className="font-semibold text-base text-white">{prod.name}</h3>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">{prod.description}</p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-emerald-400">{formatRupiah(prod.price)}</div>
                        <div className="text-xs text-slate-400">
                          Stok: <span className="text-slate-200 font-semibold">{prod.stock}</span> unit
                        </div>
                      </div>
                      <button
                        disabled={prod.stock <= 0}
                        onClick={() => addToCart(prod)}
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold cursor-pointer"
                      >
                        {prod.stock > 0 ? '+ Keranjang' : 'Habis'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Keranjang Checkout */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 h-fit sticky top-24">
              <h3 className="font-bold text-lg mb-4">Keranjang Pesanan</h3>
              {cart.length === 0 ? (
                <p className="text-sm text-slate-400">Belum ada item dipilih.</p>
              ) : (
                <div className="space-y-4">
                  {cart.map((item) => (
                    <div key={item.product.id} className="flex items-center justify-between text-sm">
                      <div>
                        <div className="font-medium">{item.product.name}</div>
                        <div className="text-xs text-slate-400">
                          {item.quantity} x {formatRupiah(item.product.price)}
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          setCart((prev) => prev.filter((c) => c.product.id !== item.product.id))
                        }
                        className="text-xs text-red-400 hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}

                  <div className="pt-3 border-t border-slate-800">
                    <label className="block text-xs text-slate-400 mb-1">Catatan Order</label>
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Contoh: Kirim ke gudang utama"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                    />
                  </div>

                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between font-bold">
                    <span>Total</span>
                    <span className="text-emerald-400">{formatRupiah(cartTotal)}</span>
                  </div>

                  <button
                    onClick={handleCheckout}
                    className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold text-sm cursor-pointer"
                  >
                    Checkout (Transaksi ACID)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DAFTAR PESANAN */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">
              {user.role === 'admin' ? 'Semua Pesanan Masuk (Admin)' : 'Riwayat Pesanan Saya'}
            </h2>
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="p-4">No. Order</th>
                    <th className="p-4">Total</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Catatan</th>
                    <th className="p-4">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="p-4 font-mono text-xs">{ord.order_number}</td>
                      <td className="p-4 font-semibold text-emerald-400">
                        {formatRupiah(ord.total_amount)}
                      </td>
                      <td className="p-4">
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-800">
                          {ord.status}
                        </span>
                      </td>
                      <td className="p-4 text-slate-400 text-xs">{ord.notes || '-'}</td>
                      <td className="p-4 flex flex-wrap gap-2">
                        {ord.status === 'PENDING' && (
                          <button
                            onClick={() => handleCancelOrder(ord.id)}
                            className="px-3 py-1 rounded bg-red-600/20 border border-red-500/40 text-red-300 text-xs cursor-pointer"
                          >
                            Batalkan & Pulihkan Stok
                          </button>
                        )}
                        {user.role === 'admin' &&
                          ord.status !== 'CANCELLED' &&
                          ord.status !== 'COMPLETED' && (
                            <select
                              value={ord.status}
                              onChange={(e) => handleUpdateOrderStatus(ord.id, e.target.value)}
                              className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs"
                            >
                              <option value="PENDING" disabled>
                                PENDING
                              </option>
                              <option value="PAID">PAID</option>
                              <option value="SHIPPED">SHIPPED</option>
                              <option value="COMPLETED">COMPLETED</option>
                              <option value="CANCELLED">CANCELLED</option>
                            </select>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: ADMIN GUDANG */}
        {activeTab === 'admin' && user.role === 'admin' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <form
              onSubmit={handleCreateCategory}
              className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 h-fit"
            >
              <h3 className="font-bold text-lg">Tambah Kategori Baru</h3>
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama Kategori (mis. Cloud Infrastructure)"
                className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
              />
              <input
                type="text"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Deskripsi singkat"
                className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-sm font-semibold cursor-pointer"
              >
                Simpan Kategori
              </button>
            </form>

            <form
              onSubmit={handleCreateProduct}
              className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4"
            >
              <h3 className="font-bold text-lg">Tambah Produk & Stok Awal</h3>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value)}
                  placeholder="SKU (mis. GPU-H100)"
                  className="px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
                />
                <select
                  value={prodCatId}
                  onChange={(e) => setProdCatId(e.target.value ? Number(e.target.value) : '')}
                  className="px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
                >
                  <option value="">-- Pilih Kategori --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="Nama Produk"
                className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
              />
              <input
                type="text"
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                placeholder="Deskripsi Produk"
                className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Harga (IDR)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Stok Awal</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={prodStock}
                    onChange={(e) => setProdStock(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold cursor-pointer"
              >
                Simpan Produk
              </button>

              <div className="pt-4 border-t border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-400">Daftar Produk Aktif</div>
                {products.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs py-1">
                    <span>
                      {p.sku} — {p.name} (Stok: {p.stock})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteProduct(p.id)}
                      className="text-red-400 hover:underline cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
