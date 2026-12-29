import type {
  AdminOrder,
  AdminUser,
  AdminUserAccount,
  AuditLogEntry,
  Category,
  ConsignmentRecord,
  Coupon,
  CourierProvider,
  CourierStatus,
  CustomerRecord,
  DashboardData,
  HeroSlide,
  IntegrationsSettings,
  InventoryAdjustment,
  LoginResponse,
  MediaItem,
  OrderStatus,
  PaginatedResponse,
  Product,
  ReportsData,
  SalesPoint,
  SiteSettings,
} from '@/types/api';
import {
  SEED_ADJUSTMENTS,
  SEED_CATEGORIES,
  SEED_COURIERS,
  SEED_HERO_SLIDES,
  SEED_MEDIA,
  SEED_ORDERS,
  SEED_PRODUCTS,
  SEED_SETTINGS,
} from './seed';
import {
  SEED_ADMIN_USERS,
  SEED_AUDIT_LOG,
  SEED_COUPONS,
  SEED_INTEGRATIONS,
} from './integrationsSeed';

const DB_KEY = 'kf_admin_mock_db_v2';

function maskSecret(val?: string): string {
  if (!val || !val.trim()) return '';
  const s = val.trim();
  return `••••${s.slice(-4)}`;
}

interface MockDb {
  settings: SiteSettings;
  integrations: IntegrationsSettings;
  coupons: Coupon[];
  users: AdminUserAccount[];
  auditLog: AuditLogEntry[];
  categories: Category[];
  products: Product[];
  heroSlides: HeroSlide[];
  media: MediaItem[];
  orders: AdminOrder[];
  couriers: CourierStatus[];
  adjustments: InventoryAdjustment[];
  blacklistedPhones: string[];
}

function getDb(): MockDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      return JSON.parse(raw) as MockDb;
    }
  } catch {
    // ignore
  }
  const initial: MockDb = {
    settings: SEED_SETTINGS,
    integrations: SEED_INTEGRATIONS,
    coupons: SEED_COUPONS,
    users: SEED_ADMIN_USERS,
    auditLog: SEED_AUDIT_LOG,
    categories: SEED_CATEGORIES,
    products: SEED_PRODUCTS,
    heroSlides: SEED_HERO_SLIDES,
    media: SEED_MEDIA,
    orders: SEED_ORDERS,
    couriers: SEED_COURIERS,
    adjustments: SEED_ADJUSTMENTS,
    blacklistedPhones: [],
  };
  saveDb(initial);
  return initial;
}

function saveDb(db: MockDb) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // ignore
  }
}

function delay(ms = 120) {
  return new Promise((r) => setTimeout(r, ms));
}

export class MockApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function buildSalesSeries(days: number, orders: AdminOrder[]): SalesPoint[] {
  const points: SalesPoint[] = [];
  const base = new Date('2026-12-29T00:00:00Z');
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const matching = orders.filter((o) => o.created_at.slice(0, 10) === iso && o.status !== 'cancelled');
    const mockWave = matching.length > 0 ? 0 : ((i * 7 + 3) % 4) * 950 + (i % 2 === 0 ? 1200 : 600);
    points.push({
      date: d.toLocaleDateString('en-BD', { month: 'short', day: 'numeric' }),
      sales: matching.reduce((s, o) => s + o.total, 0) + mockWave,
      orders: matching.length + (mockWave > 0 ? Math.max(1, Math.round(mockWave / 1450)) : 0),
    });
  }
  return points;
}

function deriveCustomers(db: MockDb): CustomerRecord[] {
  const map = new Map<string, CustomerRecord>();
  for (const o of db.orders) {
    const key = o.phone;
    const existing = map.get(key);
    const isReturn = o.status === 'returned' ? 1 : 0;
    const spent = o.status === 'cancelled' || o.status === 'returned' ? 0 : o.total;
    if (!existing) {
      map.set(key, {
        id: o.customer_id,
        name: o.customer_name,
        phone: o.phone,
        address: o.address,
        area: o.area,
        order_count: 1,
        total_spent_bdt: spent,
        return_count: isReturn,
        blacklisted: db.blacklistedPhones.includes(o.phone),
        last_order_at: o.created_at,
      });
    } else {
      existing.order_count += 1;
      existing.total_spent_bdt += spent;
      existing.return_count += isReturn;
      if (new Date(o.created_at) > new Date(existing.last_order_at)) {
        existing.last_order_at = o.created_at;
        existing.address = o.address;
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.last_order_at).getTime() - new Date(a.last_order_at).getTime()
  );
}

export async function mockRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string | null
): Promise<T> {
  await delay();
  const url = new URL(path, 'http://mock.local');
  const pathname = url.pathname.replace(/^\/api\/v1/, '');
  const db = getDb();

  // --- Auth ---
  if (method === 'POST' && pathname === '/admin/login') {
    const payload = (body || {}) as { email?: string; password?: string };
    const email = payload.email?.trim().toLowerCase() || '';
    const password = payload.password || '';
    if (!email || !password) {
      throw new MockApiError(400, 'INVALID_CREDENTIALS', 'Email and password are required.');
    }
    if (password.length < 4) {
      throw new MockApiError(401, 'UNAUTHORIZED', 'Invalid email or password.');
    }
    const isStaff = email.includes('staff');
    const user: AdminUser = {
      id: isStaff ? 'usr-staff' : 'usr-owner',
      name: isStaff ? 'Store Staff' : db.settings.admin_name || 'Khandani Admin',
      email,
      role: isStaff ? 'staff' : 'owner',
    };
    const res: LoginResponse = {
      token: `mock-jwt.${btoa(JSON.stringify(user))}.sig`,
      user,
    };
    return res as T;
  }

  // Require token for all other /admin/* routes
  if (pathname.startsWith('/admin/') && !token) {
    throw new MockApiError(401, 'UNAUTHORIZED', 'Session expired. Please sign in again.');
  }

  // Decode mock user role & enforce 403 on owner-only endpoints
  let reqRole: 'owner' | 'staff' = 'owner';
  if (token && token.startsWith('mock-jwt.')) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1] || '')) as Partial<AdminUser>;
      if (payload.role === 'staff') reqRole = 'staff';
    } catch {
      // ignore malformed token
    }
  }

  const isOwnerOnlyEndpoint =
    pathname.startsWith('/admin/settings') ||
    pathname.startsWith('/admin/integrations') ||
    pathname.startsWith('/admin/delivery') ||
    pathname.startsWith('/admin/reports') ||
    pathname.startsWith('/admin/users') ||
    pathname.startsWith('/admin/audit-log') ||
    (pathname.startsWith('/admin/coupons') && method !== 'GET');

  if (reqRole === 'staff' && isOwnerOnlyEndpoint) {
    throw new MockApiError(403, 'FORBIDDEN', 'Owner permission required for this resource.');
  }

  // --- Dashboard ---
  if (method === 'GET' && pathname === '/admin/dashboard') {
    const todayIso = '2026-12-29';
    const todayOrders = db.orders.filter((o) => o.created_at.startsWith(todayIso));
    const lowStock = db.products
      .filter((p) => p.status === 'Active')
      .flatMap((p) =>
        p.variants
          .filter((v) => v.stock <= 50)
          .map((v) => ({
            variant_id: v.id,
            product_name: p.name,
            size: v.size,
            sku: v.sku,
            stock: v.stock,
          }))
      )
      .sort((a, b) => a.stock - b.stock);

    const topProducts = db.products
      .filter((p) => p.status === 'Active')
      .map((p) => {
        const items = db.orders
          .filter((o) => o.status !== 'cancelled')
          .flatMap((o) => o.items)
          .filter((i) => i.product_id === p.id);
        return {
          product_id: p.id,
          name: p.name,
          image: p.images[0] || 'images/khandani-logo.png',
          units_sold: items.reduce((s, i) => s + i.qty, 0),
          revenue_bdt: items.reduce((s, i) => s + i.line_total_bdt, 0),
        };
      })
      .sort((a, b) => b.revenue_bdt - a.revenue_bdt);

    const data: DashboardData = {
      today_orders: todayOrders.length,
      today_sales: todayOrders.reduce((s, o) => s + o.total, 0),
      pending_count: db.orders.filter((o) => o.status === 'pending').length,
      delivered_count: db.orders.filter((o) => o.status === 'delivered').length,
      series_7d: buildSalesSeries(7, db.orders),
      series_30d: buildSalesSeries(30, db.orders),
      top_products: topProducts,
      low_stock: lowStock,
      courier_balances: db.couriers,
      recent_orders: db.orders.slice(0, 6),
    };
    return data as T;
  }

  // --- Orders ---
  if (method === 'GET' && pathname === '/admin/orders') {
    const status = url.searchParams.get('status') || '';
    const search = url.searchParams.get('search')?.toLowerCase().trim() || '';
    const courier = url.searchParams.get('courier') || '';
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const perPage = Math.max(1, Number(url.searchParams.get('per_page') || 20));

    let list = db.orders.map((o) => ({
      ...o,
      is_blacklisted: db.blacklistedPhones.includes(o.phone),
    }));
    if (status && status !== 'all') list = list.filter((o) => o.status === status);
    if (courier && courier !== 'all') list = list.filter((o) => o.courier === courier);
    if (search) {
      list = list.filter(
        (o) =>
          o.order_number.toLowerCase().includes(search) ||
          o.customer_name.toLowerCase().includes(search) ||
          o.phone.includes(search) ||
          (o.tracking_code || '').toLowerCase().includes(search)
      );
    }
    const total = list.length;
    const res: PaginatedResponse<AdminOrder> = {
      items: list.slice((page - 1) * perPage, page * perPage),
      total,
      page,
      per_page: perPage,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    };
    return res as T;
  }

  if (method === 'GET' && pathname === '/admin/orders/counts') {
    const counts: Record<string, number> = {
      all: db.orders.length,
      pending: 0,
      confirmed: 0,
      shipped: 0,
      delivered: 0,
      returned: 0,
      cancelled: 0,
    };
    for (const o of db.orders) counts[o.status] = (counts[o.status] || 0) + 1;
    return counts as T;
  }

  const orderIdMatch = pathname.match(/^\/admin\/orders\/([^/]+)$/);
  if (method === 'GET' && orderIdMatch) {
    const o = db.orders.find((x) => x.id === orderIdMatch[1]);
    if (!o) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    return { ...o, is_blacklisted: db.blacklistedPhones.includes(o.phone) } as T;
  }

  if (method === 'PATCH' && orderIdMatch) {
    const idx = db.orders.findIndex((x) => x.id === orderIdMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const patch = body as Partial<AdminOrder>;
    const updated: AdminOrder = {
      ...db.orders[idx],
      address: patch.address ?? db.orders[idx].address,
      note: patch.note ?? db.orders[idx].note,
      customer_name: patch.customer_name ?? db.orders[idx].customer_name,
      area: patch.area ?? db.orders[idx].area,
      updated_at: new Date().toISOString(),
    };
    if (patch.area && patch.area !== db.orders[idx].area) {
      updated.delivery_charge =
        patch.area === 'inside_dhaka'
          ? db.settings.delivery_charge_inside_dhaka_bdt
          : db.settings.delivery_charge_outside_dhaka_bdt;
      updated.total = updated.subtotal + updated.delivery_charge;
    }
    db.orders[idx] = updated;
    saveDb(db);
    return updated as T;
  }

  const orderConfirmMatch = pathname.match(/^\/admin\/orders\/([^/]+)\/confirm$/);
  if (method === 'POST' && orderConfirmMatch) {
    const idx = db.orders.findIndex((x) => x.id === orderConfirmMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const { courier } = (body || {}) as { courier: CourierProvider };
    const prefix = courier === 'pathao' ? 'PTH' : 'SF';
    const rand = Math.floor(100000 + Math.random() * 899999);
    const consignment_id = `${prefix}-${rand}`;
    const tracking_code = courier === 'pathao' ? `PTH-BD-${rand}` : `STDF-BD-${rand}`;
    const now = new Date().toISOString();
    db.orders[idx] = {
      ...db.orders[idx],
      status: 'confirmed',
      courier,
      consignment_id,
      tracking_code,
      updated_at: now,
      timeline: [
        ...db.orders[idx].timeline,
        {
          status: 'confirmed',
          label: `Confirmed & booked with ${courier === 'pathao' ? 'Pathao' : 'Steadfast'}`,
          note: `Tracking: ${tracking_code}`,
          timestamp: now,
        },
      ],
    };
    saveDb(db);
    return { consignment_id, tracking_code, status: 'confirmed' } as T;
  }

  if (method === 'POST' && pathname === '/admin/orders/bulk-confirm') {
    const { ids, courier } = (body || {}) as { ids: string[]; courier: CourierProvider };
    const now = new Date().toISOString();
    const results: Array<{ id: string; consignment_id: string; tracking_code: string }> = [];
    for (const id of ids) {
      const idx = db.orders.findIndex((x) => x.id === id);
      if (idx !== -1 && db.orders[idx].status === 'pending') {
        const prefix = courier === 'pathao' ? 'PTH' : 'SF';
        const rand = Math.floor(100000 + Math.random() * 899999);
        const consignment_id = `${prefix}-${rand}`;
        const tracking_code = courier === 'pathao' ? `PTH-BD-${rand}` : `STDF-BD-${rand}`;
        db.orders[idx] = {
          ...db.orders[idx],
          status: 'confirmed',
          courier,
          consignment_id,
          tracking_code,
          updated_at: now,
          timeline: [
            ...db.orders[idx].timeline,
            { status: 'confirmed', label: `Bulk confirmed with ${courier}`, timestamp: now },
          ],
        };
        results.push({ id, consignment_id, tracking_code });
      }
    }
    saveDb(db);
    return { confirmed_count: results.length, results } as T;
  }

  const orderCancelMatch = pathname.match(/^\/admin\/orders\/([^/]+)\/cancel$/);
  if (method === 'POST' && orderCancelMatch) {
    const idx = db.orders.findIndex((x) => x.id === orderCancelMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const now = new Date().toISOString();
    db.orders[idx] = {
      ...db.orders[idx],
      status: 'cancelled',
      updated_at: now,
      timeline: [...db.orders[idx].timeline, { status: 'cancelled', label: 'Cancelled by admin', timestamp: now }],
    };
    saveDb(db);
    return db.orders[idx] as T;
  }

  const orderStatusMatch = pathname.match(/^\/admin\/orders\/([^/]+)\/status$/);
  if (method === 'POST' && orderStatusMatch) {
    const idx = db.orders.findIndex((x) => x.id === orderStatusMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const { status } = (body || {}) as { status: OrderStatus };
    const now = new Date().toISOString();
    db.orders[idx] = {
      ...db.orders[idx],
      status,
      payment_status: status === 'delivered' ? 'paid' : db.orders[idx].payment_status,
      updated_at: now,
      timeline: [...db.orders[idx].timeline, { status, label: `Status updated to ${status}`, timestamp: now }],
    };
    saveDb(db);
    return db.orders[idx] as T;
  }

  const orderNoteMatch = pathname.match(/^\/admin\/orders\/([^/]+)\/notes$/);
  if (method === 'POST' && orderNoteMatch) {
    const idx = db.orders.findIndex((x) => x.id === orderNoteMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const { text } = (body || {}) as { text: string };
    const note = { id: `note-${Date.now()}`, author: db.settings.admin_name || 'Admin', text, created_at: new Date().toISOString() };
    db.orders[idx].notes = [...db.orders[idx].notes, note];
    saveDb(db);
    return db.orders[idx] as T;
  }

  const orderBlacklistMatch = pathname.match(/^\/admin\/orders\/([^/]+)\/blacklist$/);
  if (method === 'POST' && orderBlacklistMatch) {
    const o = db.orders.find((x) => x.id === orderBlacklistMatch[1]);
    if (!o) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    if (db.blacklistedPhones.includes(o.phone)) {
      db.blacklistedPhones = db.blacklistedPhones.filter((p) => p !== o.phone);
    } else {
      db.blacklistedPhones = [...db.blacklistedPhones, o.phone];
    }
    saveDb(db);
    return { phone: o.phone, blacklisted: db.blacklistedPhones.includes(o.phone) } as T;
  }

  // --- Products ---
  if (method === 'GET' && pathname === '/admin/products') {
    return db.products as T;
  }
  if (method === 'POST' && pathname === '/admin/products') {
    const payload = body as Partial<Product>;
    const id = `prod-${Date.now()}`;
    const newProd: Product = {
      id,
      name: payload.name || 'New Product',
      name_bn: payload.name_bn || '',
      slug: payload.slug || (payload.name || 'product').toLowerCase().replace(/\s+/g, '-'),
      sku: payload.sku || `SKU-${Date.now()}`,
      category: payload.category || 'Mustard Oil',
      category_slug: (payload.category || 'mustard-oil').toLowerCase().replace(/\s+/g, '-'),
      description_en: payload.description_en || '',
      description_bn: payload.description_bn || '',
      base_price_bdt: Number(payload.base_price_bdt || 0),
      compare_at_price_bdt: payload.compare_at_price_bdt ?? null,
      unit: payload.unit || 'pcs',
      weight: Number(payload.weight || 1),
      featured: Boolean(payload.featured),
      new_arrival: Boolean(payload.new_arrival),
      status: payload.status || 'Active',
      images: payload.images || [],
      variants: (payload.variants || []).map((v, i) => ({
        ...v,
        id: v.id || `var-${Date.now()}-${i}`,
        product_id: id,
      })),
      tags: payload.tags || [],
      seo_title: payload.seo_title || payload.name || '',
      seo_description: payload.seo_description || '',
      created_at: new Date().toISOString(),
    };
    db.products = [newProd, ...db.products];
    saveDb(db);
    return newProd as T;
  }
  const prodMatch = pathname.match(/^\/admin\/products\/([^/]+)$/);
  if (method === 'PATCH' && prodMatch) {
    const idx = db.products.findIndex((p) => p.id === prodMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'NOT_FOUND', 'Product not found.');
    const patch = body as Partial<Product>;
    db.products[idx] = { ...db.products[idx], ...patch };
    saveDb(db);
    return db.products[idx] as T;
  }
  if (method === 'DELETE' && prodMatch) {
    db.products = db.products.filter((p) => p.id !== prodMatch[1]);
    saveDb(db);
    return { deleted: true } as T;
  }

  // --- Categories ---
  if (method === 'GET' && pathname === '/admin/categories') {
    return [...db.categories].sort((a, b) => a.sort - b.sort) as T;
  }
  if (method === 'POST' && pathname === '/admin/categories') {
    const payload = body as Partial<Category>;
    const created: Category = {
      id: `cat-${Date.now()}`,
      name: payload.name || 'New Category',
      name_bn: payload.name_bn || '',
      slug: payload.slug || (payload.name || 'category').toLowerCase().replace(/\s+/g, '-'),
      image: payload.image ?? null,
      sort: db.categories.length,
      show_on_website: payload.show_on_website ?? true,
    };
    db.categories.push(created);
    saveDb(db);
    return created as T;
  }
  const catMatch = pathname.match(/^\/admin\/categories\/([^/]+)$/);
  if (method === 'PATCH' && catMatch) {
    const idx = db.categories.findIndex((c) => c.id === catMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'NOT_FOUND', 'Category not found.');
    db.categories[idx] = { ...db.categories[idx], ...(body as Partial<Category>) };
    saveDb(db);
    return db.categories[idx] as T;
  }
  if (method === 'DELETE' && catMatch) {
    db.categories = db.categories.filter((c) => c.id !== catMatch[1]);
    saveDb(db);
    return { deleted: true } as T;
  }

  // --- Hero Slides ---
  if (method === 'GET' && pathname === '/admin/hero-slides') {
    return [...db.heroSlides].sort((a, b) => a.order - b.order) as T;
  }
  if (method === 'POST' && pathname === '/admin/hero-slides') {
    const payload = body as Partial<HeroSlide>;
    const created: HeroSlide = {
      id: `slide-${Date.now()}`,
      title_en: payload.title_en || 'New Slide',
      title_bn: payload.title_bn || '',
      subtitle_en: payload.subtitle_en || '',
      subtitle_bn: payload.subtitle_bn || '',
      button_text_en: payload.button_text_en || 'Shop Now',
      button_text_bn: payload.button_text_bn || '',
      button_link: payload.button_link || '/products',
      image: payload.image || 'images/202612291111_hero-banner_optimized.jpg',
      order: db.heroSlides.length,
      active: payload.active ?? true,
    };
    db.heroSlides.push(created);
    saveDb(db);
    return created as T;
  }
  const slideMatch = pathname.match(/^\/admin\/hero-slides\/([^/]+)$/);
  if (method === 'PATCH' && slideMatch) {
    const idx = db.heroSlides.findIndex((s) => s.id === slideMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'NOT_FOUND', 'Slide not found.');
    db.heroSlides[idx] = { ...db.heroSlides[idx], ...(body as Partial<HeroSlide>) };
    saveDb(db);
    return db.heroSlides[idx] as T;
  }
  if (method === 'DELETE' && slideMatch) {
    db.heroSlides = db.heroSlides.filter((s) => s.id !== slideMatch[1]);
    saveDb(db);
    return { deleted: true } as T;
  }

  // --- Media ---
  if (method === 'GET' && pathname === '/admin/media') {
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const sort = url.searchParams.get('sort') || 'newest';
    const computeUsage = (imgUrl: string): string[] => {
      const used: string[] = [];
      if (db.settings.logo === imgUrl) used.push('Site Logo');
      for (const s of db.heroSlides) {
        if (s.image === imgUrl) used.push(`Hero: ${s.title_en.slice(0, 28)}`);
      }
      for (const c of db.categories) {
        if (c.image === imgUrl) used.push(`Category: ${c.name}`);
      }
      for (const p of db.products) {
        if (p.images.includes(imgUrl)) used.push(`Product: ${p.name}`);
        for (const v of p.variants) {
          if (v.image === imgUrl) used.push(`Variant: ${p.name} (${v.size})`);
        }
      }
      return Array.from(new Set(used));
    };

    let list = db.media.map((m) => ({
      ...m,
      used_in: computeUsage(m.url),
    }));
    if (search) {
      list = list.filter((m) => m.filename.toLowerCase().includes(search));
    }
    if (sort === 'oldest') {
      list.sort((a, b) => new Date(a.uploaded_at).getTime() - new Date(b.uploaded_at).getTime());
    } else if (sort === 'name') {
      list.sort((a, b) => a.filename.localeCompare(b.filename));
    } else {
      list.sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime());
    }
    return list as T;
  }
  if (method === 'POST' && pathname === '/admin/media') {
    const payload = body as { filename: string; size_bytes: number; mime_type: string; url?: string; alt?: string; width?: number; height?: number };
    const created: MediaItem = {
      id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      filename: payload.filename,
      url: payload.url || `images/${payload.filename}`,
      size_bytes: payload.size_bytes,
      mime_type: payload.mime_type,
      alt: payload.alt || '',
      width: payload.width ?? null,
      height: payload.height ?? null,
      used_in: [],
      uploaded_at: new Date().toISOString(),
    };
    db.media = [created, ...db.media];
    saveDb(db);
    return created as T;
  }
  if (method === 'POST' && pathname === '/admin/media/bulk-delete') {
    const { ids } = (body || {}) as { ids: string[] };
    const set = new Set(ids || []);
    db.media = db.media.filter((m) => !set.has(m.id));
    saveDb(db);
    return { deleted_count: set.size } as T;
  }
  const mediaMatch = pathname.match(/^\/admin\/media\/([^/]+)$/);
  if (method === 'PATCH' && mediaMatch) {
    const idx = db.media.findIndex((m) => m.id === mediaMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'NOT_FOUND', 'Media item not found.');
    const patch = body as Partial<MediaItem>;
    db.media[idx] = { ...db.media[idx], alt: patch.alt ?? db.media[idx].alt };
    saveDb(db);
    return db.media[idx] as T;
  }
  if (method === 'DELETE' && mediaMatch) {
    db.media = db.media.filter((m) => m.id !== mediaMatch[1]);
    saveDb(db);
    return { deleted: true } as T;
  }

  // --- Inventory ---
  if (method === 'GET' && pathname === '/admin/inventory') {
    const rows = db.products.flatMap((p) =>
      p.variants.map((v) => ({
        variant_id: v.id,
        product_id: p.id,
        product_name: p.name,
        category: p.category,
        status: p.status,
        image: v.image || p.images[0] || '',
        size: v.size,
        sku: v.sku,
        stock: v.stock,
        price_bdt: v.price_bdt,
      }))
    );
    return { rows, adjustments: db.adjustments } as T;
  }
  if (method === 'POST' && pathname === '/admin/inventory/adjust') {
    const { variant_id, delta, reason } = body as {
      variant_id: string;
      delta: number;
      reason: string;
    };
    for (const p of db.products) {
      const v = p.variants.find((x) => x.id === variant_id);
      if (v) {
        const prev = v.stock;
        v.stock = Math.max(0, v.stock + delta);
        const adj: InventoryAdjustment = {
          id: `adj-${Date.now()}`,
          variant_id,
          product_name: p.name,
          size: v.size,
          sku: v.sku,
          delta,
          previous_stock: prev,
          new_stock: v.stock,
          reason: reason || 'Manual adjustment',
          actor: db.settings.admin_name || 'Admin',
          created_at: new Date().toISOString(),
        };
        db.adjustments = [adj, ...db.adjustments];
        saveDb(db);
        return adj as T;
      }
    }
    throw new MockApiError(404, 'VARIANT_NOT_FOUND', 'Variant not found.');
  }

  // --- Customers ---
  if (method === 'GET' && pathname === '/admin/customers') {
    return deriveCustomers(db) as T;
  }

  // --- Courier ---
  if (method === 'GET' && pathname === '/admin/courier/status') {
    const consignments: ConsignmentRecord[] = db.orders
      .filter((o) => o.consignment_id && o.courier)
      .map((o) => ({
        consignment_id: o.consignment_id!,
        order_number: o.order_number,
        courier: o.courier!,
        tracking_code: o.tracking_code || '',
        customer_name: o.customer_name,
        phone: o.phone,
        cod_amount: o.total,
        status: o.status,
        created_at: o.updated_at,
      }));
    return {
      couriers: db.couriers,
      default_courier: db.settings.default_courier || 'steadfast',
      consignments,
    } as T;
  }
  if (method === 'PATCH' && pathname === '/admin/courier/default') {
    const { provider } = body as { provider: CourierProvider };
    db.settings.default_courier = provider;
    db.couriers = db.couriers.map((c) => ({ ...c, is_default: c.provider === provider }));
    saveDb(db);
    return { default_courier: provider, couriers: db.couriers } as T;
  }

  // --- Reports ---
  if (method === 'GET' && pathname === '/admin/reports/summary') {
    const days = Number(url.searchParams.get('days') || 30);
    const validOrders = db.orders.filter((o) => o.status !== 'cancelled');
    const returned = db.orders.filter((o) => o.status === 'returned').length;
    const byProductMap = new Map<string, { name: string; units: number; revenue_bdt: number }>();
    for (const o of validOrders) {
      for (const i of o.items) {
        const cur = byProductMap.get(i.product_id) || { name: i.product_name, units: 0, revenue_bdt: 0 };
        cur.units += i.qty;
        cur.revenue_bdt += i.line_total_bdt;
        byProductMap.set(i.product_id, cur);
      }
    }
    const inside = validOrders.filter((o) => o.area === 'inside_dhaka');
    const outside = validOrders.filter((o) => o.area === 'outside_dhaka');
    const courierStats = (['steadfast', 'pathao'] as CourierProvider[]).map((prov) => {
      const list = db.orders.filter((o) => o.courier === prov);
      const del = list.filter((o) => o.status === 'delivered').length;
      const ret = list.filter((o) => o.status === 'returned').length;
      const completed = del + ret;
      return {
        courier: prov === 'steadfast' ? 'Steadfast' : 'Pathao',
        total: list.length,
        delivered: del,
        returned: ret,
        rate_pct: completed > 0 ? Math.round((del / completed) * 1000) / 10 : 100,
      };
    });
    const report: ReportsData = {
      sales_by_day: buildSalesSeries(days, db.orders),
      by_product: Array.from(byProductMap.values()).sort((a, b) => b.revenue_bdt - a.revenue_bdt),
      by_area: [
        { area: 'Inside Dhaka', orders: inside.length, revenue_bdt: inside.reduce((s, o) => s + o.total, 0) },
        { area: 'Outside Dhaka', orders: outside.length, revenue_bdt: outside.reduce((s, o) => s + o.total, 0) },
      ],
      return_rate_pct:
        db.orders.length > 0 ? Math.round((returned / db.orders.length) * 1000) / 10 : 0,
      courier_success_rate: courierStats,
      total_revenue_bdt: validOrders.reduce((s, o) => s + o.total, 0),
      total_orders: validOrders.length,
    };
    return report as T;
  }

  // --- Settings & Integrations ---
  if (method === 'GET' && pathname === '/admin/settings') {
    return db.settings as T;
  }
  if (method === 'PATCH' && pathname === '/admin/settings') {
    db.settings = { ...db.settings, ...(body as Partial<SiteSettings>) };
    saveDb(db);
    return db.settings as T;
  }
  if (method === 'GET' && pathname === '/admin/settings/integrations') {
    return db.integrations as T;
  }
  if (method === 'PATCH' && pathname === '/admin/settings/integrations') {
    const p = body as Partial<IntegrationsSettings>;
    if (p.analytics) {
      const next = { ...db.integrations.analytics, ...p.analytics };
      if (p.analytics.meta_capi_token) {
        next.meta_capi_token_masked = maskSecret(p.analytics.meta_capi_token);
        delete next.meta_capi_token;
      }
      db.integrations.analytics = next;
    }
    if (p.courier) {
      const next = { ...db.integrations.courier, ...p.courier };
      if (p.courier.steadfast_api_key) next.steadfast_api_key_masked = maskSecret(p.courier.steadfast_api_key);
      if (p.courier.steadfast_secret) next.steadfast_secret_masked = maskSecret(p.courier.steadfast_secret);
      if (p.courier.steadfast_webhook_token) next.steadfast_webhook_token_masked = maskSecret(p.courier.steadfast_webhook_token);
      if (p.courier.pathao_client_id) next.pathao_client_id_masked = maskSecret(p.courier.pathao_client_id);
      if (p.courier.pathao_client_secret) next.pathao_client_secret_masked = maskSecret(p.courier.pathao_client_secret);
      if (p.courier.pathao_webhook_secret) next.pathao_webhook_secret_masked = maskSecret(p.courier.pathao_webhook_secret);
      delete next.steadfast_api_key;
      delete next.steadfast_secret;
      delete next.steadfast_webhook_token;
      delete next.pathao_client_id;
      delete next.pathao_client_secret;
      delete next.pathao_webhook_secret;
      db.integrations.courier = next;
    }
    if (p.sms) {
      const next = { ...db.integrations.sms, ...p.sms };
      if (p.sms.api_key) {
        next.api_key_masked = maskSecret(p.sms.api_key);
        delete next.api_key;
      }
      db.integrations.sms = next;
    }
    if (p.payments) {
      const next = { ...db.integrations.payments, ...p.payments };
      if (p.payments.bkash_app_key) next.bkash_app_key_masked = maskSecret(p.payments.bkash_app_key);
      if (p.payments.bkash_app_secret) next.bkash_app_secret_masked = maskSecret(p.payments.bkash_app_secret);
      if (p.payments.bkash_password) next.bkash_password_masked = maskSecret(p.payments.bkash_password);
      if (p.payments.nagad_public_key) next.nagad_public_key_masked = maskSecret(p.payments.nagad_public_key);
      if (p.payments.nagad_private_key) next.nagad_private_key_masked = maskSecret(p.payments.nagad_private_key);
      if (p.payments.sslcommerz_store_id) next.sslcommerz_store_id_masked = maskSecret(p.payments.sslcommerz_store_id);
      if (p.payments.sslcommerz_store_password) next.sslcommerz_store_password_masked = maskSecret(p.payments.sslcommerz_store_password);
      delete next.bkash_app_key;
      delete next.bkash_app_secret;
      delete next.bkash_password;
      delete next.nagad_public_key;
      delete next.nagad_private_key;
      delete next.sslcommerz_store_id;
      delete next.sslcommerz_store_password;
      db.integrations.payments = next;
    }
    if (p.marketing) db.integrations.marketing = { ...db.integrations.marketing, ...p.marketing };
    if (p.seo) db.integrations.seo = { ...db.integrations.seo, ...p.seo };
    if (p.store) db.integrations.store = { ...db.integrations.store, ...p.store };
    db.auditLog.unshift({
      id: `log-${Date.now()}`,
      actor: db.settings.admin_name || 'Khandani Admin',
      role: 'owner',
      action: `Updated integration settings (${Object.keys(p).join(', ')})`,
      target: 'Settings',
      ip: '103.112.44.10',
      created_at: new Date().toISOString(),
    });
    saveDb(db);
    return db.integrations as T;
  }

  const testMatch = pathname.match(/^\/admin\/integrations\/([^/]+)\/test$/);
  if (method === 'POST' && testMatch) {
    const name = decodeURIComponent(testMatch[1]);
    const now = new Date().toISOString();
    const ok = true;
    const message =
      name === 'sms'
        ? 'Test SMS queued to +880 18 9631 5082 (mock).'
        : name === 'steadfast'
        ? `Steadfast reachable — balance ৳${db.integrations.courier.steadfast_balance_bdt.toLocaleString('en-BD')}.`
        : name === 'pathao'
        ? 'Pathao OAuth verified — 2 active stores found.'
        : `${name.toUpperCase()} connection check passed (mock).`;
    if (name === 'ga4') db.integrations.analytics.ga4_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'gtm') db.integrations.analytics.gtm_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'meta_pixel') db.integrations.analytics.meta_pixel_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'meta_capi') db.integrations.analytics.meta_capi_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'tiktok_pixel') db.integrations.analytics.tiktok_pixel_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'steadfast') db.integrations.courier.steadfast_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'pathao') db.integrations.courier.pathao_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'sms') db.integrations.sms.meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'bkash') db.integrations.payments.bkash_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'nagad') db.integrations.payments.nagad_meta = { status: 'connected', last_tested_at: now, last_message: message };
    if (name === 'sslcommerz') db.integrations.payments.sslcommerz_meta = { status: 'connected', last_tested_at: now, last_message: message };
    saveDb(db);
    return { ok, message, tested_at: now } as T;
  }

  const regenMatch = pathname.match(/^\/admin\/integrations\/(steadfast|pathao)\/regenerate-token$/);
  if (method === 'POST' && regenMatch) {
    const masked = `••••${Math.random().toString(16).slice(2, 6)}`;
    if (regenMatch[1] === 'steadfast') db.integrations.courier.steadfast_webhook_token_masked = masked;
    else db.integrations.courier.pathao_webhook_secret_masked = masked;
    saveDb(db);
    return { masked } as T;
  }

  // --- Coupons ---
  if (method === 'GET' && pathname === '/admin/coupons') {
    return db.coupons as T;
  }
  if (method === 'POST' && pathname === '/admin/coupons') {
    const c = body as Partial<Coupon>;
    const created: Coupon = {
      id: `cpn-${Date.now()}`,
      code: (c.code || 'NEWCODE').toUpperCase(),
      type: c.type || 'flat',
      value: Number(c.value || 0),
      min_order_bdt: Number(c.min_order_bdt || 0),
      expiry_date: c.expiry_date || '2027-12-31',
      usage_limit: Number(c.usage_limit || 100),
      used_count: 0,
      active: c.active ?? true,
    };
    db.coupons = [created, ...db.coupons];
    saveDb(db);
    return created as T;
  }
  const cpnMatch = pathname.match(/^\/admin\/coupons\/([^/]+)$/);
  if (method === 'PATCH' && cpnMatch) {
    const idx = db.coupons.findIndex((x) => x.id === cpnMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'NOT_FOUND', 'Coupon not found.');
    db.coupons[idx] = { ...db.coupons[idx], ...(body as Partial<Coupon>) };
    saveDb(db);
    return db.coupons[idx] as T;
  }
  if (method === 'DELETE' && cpnMatch) {
    db.coupons = db.coupons.filter((x) => x.id !== cpnMatch[1]);
    saveDb(db);
    return { deleted: true } as T;
  }

  // --- Users & Audit Log ---
  if (method === 'GET' && pathname === '/admin/users') {
    return db.users as T;
  }
  if (method === 'POST' && pathname === '/admin/users') {
    const u = body as Partial<AdminUserAccount>;
    const created: AdminUserAccount = {
      id: `usr-${Date.now()}`,
      name: u.name || 'New Staff',
      email: u.email || 'staff@khandanifood.com',
      role: u.role || 'staff',
      active: true,
      permissions: u.permissions || { orders: true, products: true, inventory: true, reports: false, settings_view: false, settings_edit: false },
      last_login_at: new Date().toISOString(),
    };
    db.users.push(created);
    saveDb(db);
    return created as T;
  }
  const usrMatch = pathname.match(/^\/admin\/users\/([^/]+)$/);
  if (method === 'PATCH' && usrMatch) {
    const idx = db.users.findIndex((x) => x.id === usrMatch[1]);
    if (idx === -1) throw new MockApiError(404, 'NOT_FOUND', 'User not found.');
    db.users[idx] = { ...db.users[idx], ...(body as Partial<AdminUserAccount>) };
    saveDb(db);
    return db.users[idx] as T;
  }
  if (method === 'DELETE' && usrMatch) {
    db.users = db.users.filter((x) => x.id !== usrMatch[1]);
    saveDb(db);
    return { deleted: true } as T;
  }
  if (method === 'GET' && pathname === '/admin/audit-log') {
    return db.auditLog as T;
  }

  throw new MockApiError(404, 'NOT_FOUND', `Mock admin route not found: ${method} ${pathname}`);
}
