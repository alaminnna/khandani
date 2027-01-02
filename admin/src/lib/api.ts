import { toast } from 'sonner';
import type {
  AdminOrder,
  AdminUserAccount,
  ApiErrorPayload,
  AuditLogEntry,
  Category,
  ConsignmentRecord,
  Coupon,
  CourierProvider,
  CourierStatus,
  CustomerDetailResponse,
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
  SiteSettings,
} from '@/types/api';
import { mockRequest } from '@/mocks/handler';
import { useAuthStore } from '@/stores/authStore';

export const BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  silent?: boolean;
}

let refreshInFlight: Promise<string | null> | null = null;

function parseJwtExp(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload?.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

async function tryRefreshToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  const store = useAuthStore.getState();
  if (!store.token || !store.user || USE_MOCKS) return null;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${BASE_URL}/admin/auth/refresh`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${store.token}`,
        },
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as { token?: string } | null;
      if (data?.token && store.user) {
        useAuthStore.getState().login(data.token, store.user);
        return data.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  isRetry = false
): Promise<T> {
  const method = options.method ?? 'GET';
  let token = useAuthStore.getState().token;

  // Proactively rotate JWT in the background when < 6h remains so active owners never get logged out
  if (
    token &&
    !isRetry &&
    path !== '/admin/login' &&
    path !== '/admin/auth/refresh' &&
    !USE_MOCKS
  ) {
    const exp = parseJwtExp(token);
    const nowSec = Math.floor(Date.now() / 1000);
    if (exp && exp - nowSec > 0 && exp - nowSec < 6 * 3600) {
      void tryRefreshToken();
    }
  }

  try {
    if (USE_MOCKS) {
      return await mockRequest<T>(method, path, options.body, token);
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    if (res.status === 401 && path !== '/admin/login' && path !== '/admin/auth/refresh') {
      if (!isRetry && token) {
        const refreshed = await tryRefreshToken();
        if (refreshed) {
          return request<T>(path, options, true);
        }
      }
      // Do NOT auto-logout immediately and destroy page/drafts.
      // Open in-place re-login modal so the user can refresh their token and resume.
      const store = useAuthStore.getState();
      if (!store.sessionExpired) {
        store.setSessionExpired(true);
      }
      throw new ApiError(401, 'UNAUTHORIZED', 'Unauthorized — please re-authenticate');
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const payload = data as ApiErrorPayload | null;
      throw new ApiError(
        res.status,
        payload?.error?.code || 'REQUEST_FAILED',
        payload?.error?.message || `Request failed (${res.status})`
      );
    }
    return data as T;
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? (err as { status: number }).status
        : 0;
    if (status === 401 && path !== '/admin/login' && path !== '/admin/auth/refresh') {
      const store = useAuthStore.getState();
      if (!store.sessionExpired) {
        store.setSessionExpired(true);
      }
      throw err;
    }
    const message = err instanceof Error ? err.message : 'Request failed.';
    if (!options.silent) toast.error(message);
    throw err;
  }
}

export interface InventoryRow {
  variant_id: string;
  product_id: string;
  product_name: string;
  category: string;
  status: string;
  image: string;
  size: string;
  sku: string;
  stock: number;
  price_bdt: number;
}

export const adminApi = {
  login: (email: string, password: string) =>
    request<LoginResponse>('/admin/login', {
      method: 'POST',
      body: { email, password },
      silent: true,
    }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ changed: boolean; must_change_password: boolean }>('/admin/auth/change-password', {
      method: 'POST',
      body: { current_password, new_password },
    }),
  getDashboard: () => request<DashboardData>('/admin/dashboard'),
  getOrderCounts: () => request<Record<string, number>>('/admin/orders/counts'),
  getOrders: (params?: {
    status?: string;
    search?: string;
    courier?: string;
    date_from?: string;
    date_to?: string;
    sort?: string;
    page?: number;
    per_page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.courier) q.set('courier', params.courier);
    if (params?.date_from) q.set('date_from', params.date_from);
    if (params?.date_to) q.set('date_to', params.date_to);
    if (params?.sort) q.set('sort', params.sort);
    if (params?.page) q.set('page', String(params.page));
    if (params?.per_page) q.set('per_page', String(params.per_page));
    return request<PaginatedResponse<AdminOrder>>(`/admin/orders?${q.toString()}`);
  },
  exportOrdersCsv: async (params: {
    scope: 'filtered' | 'all';
    status?: string;
    search?: string;
    courier?: string;
    date_from?: string;
    date_to?: string;
    sort?: string;
  }) => {
    const q = new URLSearchParams({ scope: params.scope });
    if (params.status) q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    if (params.courier) q.set('courier', params.courier);
    if (params.date_from) q.set('date_from', params.date_from);
    if (params.date_to) q.set('date_to', params.date_to);
    if (params.sort) q.set('sort', params.sort);
    const token = useAuthStore.getState().token;
    const res = await fetch(`${BASE_URL}/admin/orders/export?${q.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = params.scope === 'all' ? 'khandani-orders-all.csv' : 'khandani-orders-filtered.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
  getOrder: (id: string) => request<AdminOrder>(`/admin/orders/${id}`),
  createOrder: (payload: {
    customer_name: string;
    phone: string;
    address: string;
    area: 'inside_dhaka' | 'dhaka_suburb' | 'outside_dhaka';
    items: Array<{
      variant_id: string;
      qty: number;
      unit_price_override?: number;
      override_reason?: string;
    }>;
    delivery_charge_override?: number;
    discount_bdt?: number;
    coupon_code?: string;
    payment_method?: 'cod' | 'paid_advance';
    advance_paid_bdt?: number;
    source?: 'website' | 'phone' | 'facebook' | 'whatsapp' | 'other';
    note?: string;
    status?: 'pending' | 'confirmed';
  }) =>
    request<{
      id: string;
      order_number: string;
      subtotal: number;
      discount: number;
      delivery_charge: number;
      total: number;
      status: OrderStatus;
      source: string;
    }>('/admin/orders', { method: 'POST', body: payload }),
  updateOrder: (id: string, patch: Partial<AdminOrder>) =>
    request<AdminOrder>(`/admin/orders/${id}`, { method: 'PATCH', body: patch }),
  confirmOrder: (id: string, courier: CourierProvider) =>
    request<{ consignment_id: string; tracking_code: string; status: OrderStatus }>(
      `/admin/orders/${id}/confirm`,
      { method: 'POST', body: { courier } }
    ),
  bulkConfirmOrders: (ids: string[], courier: CourierProvider) =>
    request<{ confirmed_count: number }>('/admin/orders/bulk-confirm', {
      method: 'POST',
      body: { ids, courier },
    }),
  cancelOrder: (id: string) =>
    request<AdminOrder>(`/admin/orders/${id}/cancel`, { method: 'POST' }),
  setOrderStatus: (id: string, status: OrderStatus) =>
    request<AdminOrder>(`/admin/orders/${id}/status`, { method: 'POST', body: { status } }),
  refundOrder: (id: string, payload: { amount_bdt: number; reason: string; restock: boolean }) =>
    request<{ id: string; order_number: string; status: OrderStatus; restocked: boolean }>(
      `/admin/orders/${id}/refund`,
      { method: 'POST', body: payload }
    ),
  savePage: (
    slug: string,
    payload: { title_bn: string; title_en: string; body_bn: string; body_en: string }
  ) =>
    request<{ saved: boolean; slug: string }>(`/admin/pages/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      body: payload,
    }),
  addOrderNote: (id: string, text: string) =>
    request<AdminOrder>(`/admin/orders/${id}/notes`, { method: 'POST', body: { text } }),
  toggleBlacklist: (id: string) =>
    request<{ phone: string; blacklisted: boolean }>(`/admin/orders/${id}/blacklist`, {
      method: 'POST',
    }),

  // Products
  getProducts: () => request<Product[]>('/admin/products'),
  createProduct: (data: Partial<Product>) =>
    request<Product>('/admin/products', { method: 'POST', body: data }),
  updateProduct: (id: string, data: Partial<Product>) =>
    request<Product>(`/admin/products/${id}`, { method: 'PATCH', body: data }),
  deleteProduct: (id: string) =>
    request<{ deleted: boolean }>(`/admin/products/${id}`, { method: 'DELETE' }),

  // Categories
  getCategories: () => request<Category[]>('/admin/categories'),
  createCategory: (data: Partial<Category>) =>
    request<Category>('/admin/categories', { method: 'POST', body: data }),
  updateCategory: (id: string, data: Partial<Category>) =>
    request<Category>(`/admin/categories/${id}`, { method: 'PATCH', body: data }),
  deleteCategory: (id: string) =>
    request<{ deleted: boolean }>(`/admin/categories/${id}`, { method: 'DELETE' }),

  // Hero Slides
  getHeroSlides: () => request<HeroSlide[]>('/admin/hero-slides'),
  createHeroSlide: (data: Partial<HeroSlide>) =>
    request<HeroSlide>('/admin/hero-slides', { method: 'POST', body: data }),
  updateHeroSlide: (id: string, data: Partial<HeroSlide>) =>
    request<HeroSlide>(`/admin/hero-slides/${id}`, { method: 'PATCH', body: data }),
  deleteHeroSlide: (id: string) =>
    request<{ deleted: boolean }>(`/admin/hero-slides/${id}`, { method: 'DELETE' }),

  // Media
  getMedia: (params?: { search?: string; sort?: 'newest' | 'oldest' | 'name' }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.sort) q.set('sort', params.sort);
    const qs = q.toString();
    return request<MediaItem[]>(`/admin/media${qs ? `?${qs}` : ''}`);
  },
  uploadMedia: (item: {
    filename: string;
    content_base64?: string;
    size_bytes: number;
    mime_type: string;
    url?: string;
    alt?: string;
    width?: number;
    height?: number;
  }) => request<MediaItem & { deduped?: boolean }>('/admin/media', { method: 'POST', body: item }),
  updateMediaAlt: (id: string, alt: string) =>
    request<MediaItem>(`/admin/media/${id}`, { method: 'PATCH', body: { alt } }),
  deleteMedia: (id: string) =>
    request<{ deleted: boolean }>(`/admin/media/${id}`, { method: 'DELETE' }),
  bulkDeleteMedia: (ids: string[]) =>
    request<{ deleted_count: number }>('/admin/media/bulk-delete', {
      method: 'POST',
      body: { ids },
    }),

  // Inventory
  getInventory: () =>
    request<{ rows: InventoryRow[]; adjustments: InventoryAdjustment[] }>('/admin/inventory'),
  adjustStock: (data: { variant_id: string; delta: number; reason: string }) =>
    request<InventoryAdjustment>('/admin/inventory/adjust', { method: 'POST', body: data }),

  // Customers
  getCustomers: (params?: {
    search?: string;
    filter?: string;
    area?: string;
    date_from?: string;
    date_to?: string;
    sort?: string;
    page?: number;
    per_page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.filter) q.set('filter', params.filter);
    if (params?.area) q.set('area', params.area);
    if (params?.date_from) q.set('date_from', params.date_from);
    if (params?.date_to) q.set('date_to', params.date_to);
    if (params?.sort) q.set('sort', params.sort);
    if (params?.page) q.set('page', String(params.page));
    if (params?.per_page) q.set('per_page', String(params.per_page));
    const qs = q.toString();
    return request<PaginatedResponse<CustomerRecord>>(`/admin/customers${qs ? `?${qs}` : ''}`);
  },
  exportCustomersCsv: async (params: {
    scope: 'filtered' | 'all';
    search?: string;
    filter?: string;
    area?: string;
    date_from?: string;
    date_to?: string;
    sort?: string;
  }) => {
    const q = new URLSearchParams({ scope: params.scope });
    if (params.search) q.set('search', params.search);
    if (params.filter) q.set('filter', params.filter);
    if (params.area) q.set('area', params.area);
    if (params.date_from) q.set('date_from', params.date_from);
    if (params.date_to) q.set('date_to', params.date_to);
    if (params.sort) q.set('sort', params.sort);
    const token = useAuthStore.getState().token;
    const res = await fetch(`${BASE_URL}/admin/customers/export?${q.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = params.scope === 'all' ? 'khandani-customers-all.csv' : 'khandani-customers-filtered.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
  getCustomer: (id: string) => request<CustomerDetailResponse>(`/admin/customers/${encodeURIComponent(id)}`),
  updateCustomer: (
    id: string,
    payload: {
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      area?: string;
      notes?: string;
      tags?: string;
      is_blacklisted?: boolean;
    }
  ) => request<{ updated: boolean; id: string }>(`/admin/customers/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  deleteCustomer: (id: string) =>
    request<{ deleted: boolean; mode: 'soft_deleted' | 'hard_deleted'; order_count: number }>(
      `/admin/customers/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  restoreCustomer: (id: string) =>
    request<{ restored: boolean }>(`/admin/customers/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  mergeCustomers: (primary_id: string, duplicate_ids: string[]) =>
    request<{ merged_count: number; primary_id: string }>('/admin/customers/merge', {
      method: 'POST',
      body: { primary_id, duplicate_ids },
    }),

  // Couriers
  getCourierStatus: () =>
    request<{
      couriers: CourierStatus[];
      default_courier: CourierProvider;
      consignments: ConsignmentRecord[];
    }>('/admin/courier/status'),
  setDefaultCourier: (provider: CourierProvider) =>
    request<{ default_courier: CourierProvider; couriers: CourierStatus[] }>(
      '/admin/courier/default',
      { method: 'PATCH', body: { provider } }
    ),

  // Reports
  getReports: (days = 30) => request<ReportsData>(`/admin/reports/summary?days=${days}`),

  // Settings & Integrations
  getSettings: () => request<SiteSettings>('/admin/settings'),
  updateSettings: (patch: Partial<SiteSettings>) =>
    request<SiteSettings>('/admin/settings', { method: 'PATCH', body: patch }),
  getIntegrations: () => request<IntegrationsSettings>('/admin/settings/integrations'),
  updateIntegrations: (patch: Partial<IntegrationsSettings>) =>
    request<IntegrationsSettings>('/admin/settings/integrations', {
      method: 'PATCH',
      body: patch,
    }),
  testIntegration: (name: string) =>
    request<{ ok: boolean; message: string; tested_at: string }>(
      `/admin/integrations/${encodeURIComponent(name)}/test`,
      { method: 'POST' }
    ),
  regenerateWebhookToken: (provider: 'steadfast' | 'pathao') =>
    request<{ masked: string }>(`/admin/integrations/${provider}/regenerate-token`, {
      method: 'POST',
    }),

  // Coupons
  getCoupons: () => request<Coupon[]>('/admin/coupons'),
  createCoupon: (data: Partial<Coupon>) =>
    request<Coupon>('/admin/coupons', { method: 'POST', body: data }),
  updateCoupon: (id: string, data: Partial<Coupon>) =>
    request<Coupon>(`/admin/coupons/${id}`, { method: 'PATCH', body: data }),
  deleteCoupon: (id: string) =>
    request<{ deleted: boolean }>(`/admin/coupons/${id}`, { method: 'DELETE' }),

  // Reviews
  getReviews: () =>
    request<
      Array<{
        id: string;
        product_id: string;
        product_name?: string;
        author_name: string;
        phone: string;
        rating: number;
        body: string;
        status: 'pending' | 'approved' | 'rejected';
        admin_reply?: string | null;
        verified_buyer?: boolean;
        created_at?: string;
      }>
    >('/admin/reviews'),
  updateReview: (id: string, patch: { status?: string; admin_reply?: string }) =>
    request<{ updated: boolean; id: string }>(`/admin/reviews/${id}`, {
      method: 'PATCH',
      body: patch,
    }),
  deleteReview: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/admin/reviews/${id}`, {
      method: 'DELETE',
    }),

  // Users & Audit Log
  getUsers: () => request<AdminUserAccount[]>('/admin/users'),
  createUser: (data: Partial<AdminUserAccount> & { password?: string }) =>
    request<AdminUserAccount>('/admin/users', { method: 'POST', body: data }),
  updateUser: (id: string, data: Partial<AdminUserAccount>) =>
    request<AdminUserAccount>(`/admin/users/${id}`, { method: 'PATCH', body: data }),
  resetUserPassword: (id: string, password: string) =>
    request<{ reset: boolean; session_revoked: boolean }>(`/admin/users/${id}/reset-password`, {
      method: 'POST',
      body: { password },
    }),
  revokeUserSessions: (id: string) =>
    request<{ revoked: boolean }>(`/admin/users/${id}/revoke-sessions`, { method: 'POST' }),
  deleteUser: (id: string) =>
    request<{ deleted: boolean }>(`/admin/users/${id}`, { method: 'DELETE' }),
  getAuditLog: () => request<AuditLogEntry[]>('/admin/audit-log'),
  getVersion: () =>
    request<{
      version: string;
      git_commit: string;
      git_commit_short: string;
      build_time: string;
      db_status: string;
    }>('/version'),

  // WhatsApp Operations (oxidezap/whatsapp-rust bridge)
  getWaSummary: () =>
    request<{
      engine_configured: boolean;
      status: string;
      phone_number: string | null;
      display_name: string | null;
      last_seen_at: string | null;
      queued: number;
      failed_24h: number;
      sent_24h: number;
      unread: number;
      risk_score: number;
      risk_level: 'green' | 'yellow' | 'red';
      risk_reasons: string[];
    }>('/admin/whatsapp/summary'),
  getWaSession: () =>
    request<{
      engine_configured: boolean;
      status: string;
      phone_number: string | null;
      display_name: string | null;
      profile_photo_url: string | null;
      device_name: string | null;
      battery_pct: number | null;
      qr_data: string | null;
      pairing_code: string | null;
      last_seen_at: string | null;
      session_expires_at: string | null;
      last_error: string | null;
      has_saved_state: boolean;
      engine_running?: boolean;
    }>('/admin/whatsapp/session'),
  requestWaQr: () =>
    request<{ qr_data?: string }>('/admin/whatsapp/session/qr', { method: 'POST', silent: true }),
  requestWaPairingCode: (phone_number: string) =>
    request<{ pairing_code?: string }>('/admin/whatsapp/session/pairing-code', {
      method: 'POST',
      body: { phone_number },
      silent: true,
    }),
  reconnectWaSession: () =>
    request<{ ok?: boolean; mode?: string }>('/admin/whatsapp/session/reconnect', { method: 'POST', silent: true }),
  syncWaSession: () =>
    request<{
      ok: boolean;
      engine_running: boolean;
      phone_number: string | null;
      display_name: string | null;
      device_name: string | null;
    }>('/admin/whatsapp/session/sync', { method: 'POST', silent: true }),
  logoutWaSession: () =>
    request<{ logged_out: boolean }>('/admin/whatsapp/session/logout', { method: 'POST', silent: true }),
  rotateWaSecret: () =>
    request<{ rotated: boolean }>('/admin/whatsapp/secrets/rotate', { method: 'POST', silent: true }),
  getWaConversations: (params?: { search?: string; filter?: string }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.filter) q.set('filter', params.filter);
    const qs = q.toString();
    return request<
      Array<{
        id: string;
        phone: string;
        customer_id: string | null;
        customer_name: string;
        latest_order_id: string | null;
        latest_order_number: string | null;
        assigned_staff: string | null;
        unread_count: number;
        opted_out: boolean;
        last_message_preview: string;
        last_message_at: string | null;
        bot_paused?: boolean;
        handoff_reason?: string | null;
      }>
    >(`/admin/whatsapp/conversations${qs ? `?${qs}` : ''}`);
  },
  getWaMessages: (convId: string) =>
    request<
      Array<{
        id: string;
        phone: string;
        direction: 'inbound' | 'outbound';
        msg_type: string;
        body: string;
        media_url: string | null;
        order_id: string | null;
        order_number: string | null;
        event_key: string | null;
        status: string;
        error_reason: string | null;
        attempts: number;
        actor: string | null;
        created_at: string;
      }>
    >(`/admin/whatsapp/conversations/${encodeURIComponent(convId)}/messages`),
  getWaMessagesPaged: (convId: string, opts?: { limit?: number; before?: string }) => {
    const p = new URLSearchParams({ paged: '1', limit: String(opts?.limit ?? 30) });
    if (opts?.before) p.set('before', opts.before);
    return request<{
      items: Array<{
        id: string;
        phone: string;
        direction: 'inbound' | 'outbound';
        msg_type: string;
        body: string;
        media_url: string | null;
        order_id: string | null;
        order_number: string | null;
        event_key: string | null;
        status: string;
        error_reason: string | null;
        attempts: number;
        actor: string | null;
        created_at: string;
      }>;
      has_more: boolean;
      next_before: string | null;
    }>(`/admin/whatsapp/conversations/${encodeURIComponent(convId)}/messages?${p.toString()}`);
  },
  markWaRead: (convId: string) =>
    request<{ ok: boolean }>(`/admin/whatsapp/conversations/${encodeURIComponent(convId)}/read`, { method: 'POST' }),
  resolveWaConversation: (convId: string) =>
    request<{ ok: boolean; bot_paused: boolean }>(
      `/admin/whatsapp/conversations/${encodeURIComponent(convId)}/resolve`,
      { method: 'POST' }
    ),
  assignWaChat: (convId: string, staff: string) =>
    request<{ ok: boolean }>(`/admin/whatsapp/conversations/${encodeURIComponent(convId)}/assign`, {
      method: 'POST',
      body: { staff },
    }),
  sendWaMessage: (payload: {
    phone: string;
    body: string;
    msg_type?: 'text' | 'image' | 'document' | 'location';
    media_url?: string;
    order_id?: string;
    order_number?: string;
    customer_name?: string;
  }) =>
    request<{ id: string; conversation_id: string; status: string; error_reason?: string | null }>(
      '/admin/whatsapp/send',
      { method: 'POST', body: payload, silent: true }
    ),
  getWaTemplates: () =>
    request<
      Array<{
        event_key: string;
        label_en: string;
        label_bn: string;
        enabled: boolean;
        delay_minutes: number;
        allow_after_opt_out: boolean;
        body_bn: string;
        body_en: string;
        variants_bn: string[];
        variants_en: string[];
      }>
    >('/admin/whatsapp/templates'),
  updateWaTemplate: (
    eventKey: string,
    patch: Partial<{
      enabled: boolean;
      delay_minutes: number;
      allow_after_opt_out: boolean;
      body_bn: string;
      body_en: string;
      variants_bn: string[];
      variants_en: string[];
    }>
  ) =>
    request<{ ok: boolean }>(`/admin/whatsapp/templates/${encodeURIComponent(eventKey)}`, {
      method: 'PATCH',
      body: patch,
    }),
  previewWaTemplate: (body: string, order_id?: string, variants?: string[]) =>
    request<{ rendered: string }>('/admin/whatsapp/templates/preview', {
      method: 'POST',
      body: { body, order_id, variants },
    }),
  getWaRules: () =>
    request<{
      automation_paused: boolean;
      pause_reason: string | null;
      hourly_cap: number;
      daily_cap: number;
      min_delay_secs: number;
      max_delay_secs: number;
      warmup_mode: boolean;
      warmup_day: number;
      auto_pause_fail_rate_pct: number;
      working_hours_start: string;
      working_hours_end: string;
      away_message_bn: string;
      away_message_en: string;
      bot_enabled: boolean;
      default_lang: string;
    }>('/admin/whatsapp/rules'),
  updateWaRules: (patch: Record<string, unknown>) =>
    request<{ ok: boolean }>('/admin/whatsapp/rules', { method: 'PATCH', body: patch }),
  getWaQueue: (params?: { status?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<
      Array<{
        id: string;
        phone: string;
        direction: string;
        msg_type: string;
        body: string;
        order_number: string | null;
        event_key: string | null;
        status: string;
        error_reason: string | null;
        attempts: number;
        max_attempts: number;
        actor: string | null;
        created_at: string;
      }>
    >(`/admin/whatsapp/queue${qs ? `?${qs}` : ''}`);
  },
  retryWaMessage: (id: string) =>
    request<{ status: string; error_reason?: string }>(`/admin/whatsapp/queue/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    }),
  getWaHealth: () =>
    request<{
      risk_score: number;
      risk_level: 'green' | 'yellow' | 'red';
      risk_reasons: string[];
      fail_rate_pct: number;
      sent_24h: number;
      sent_1h: number;
      failed_24h: number;
      queued_count: number;
      opt_out_count: number;
      effective_daily_cap: number;
      hourly_cap: number;
      rate_allowed: boolean;
      rate_reason: string | null;
      suppressions: Array<{
        phone: string;
        reason: string;
        note: string;
        source: string;
        created_at: string;
      }>;
    }>('/admin/whatsapp/health'),
  addWaSuppression: (phone: string, reason = 'manual', note = '') =>
    request<{ ok: boolean; phone: string }>('/admin/whatsapp/suppressions', {
      method: 'POST',
      body: { phone, reason, note },
    }),
  removeWaSuppression: (phone: string) =>
    request<{ deleted: boolean }>(`/admin/whatsapp/suppressions/${encodeURIComponent(phone)}`, {
      method: 'DELETE',
    }),
  getWaOrderContext: (id: string) =>
    request<{
      phone: string;
      customer_name: string;
      order_number: string;
      messages: Array<{
        id: string;
        direction: string;
        body: string;
        status: string;
        event_key: string | null;
        error_reason: string | null;
        created_at: string;
      }>;
    }>(`/admin/whatsapp/context/order/${encodeURIComponent(id)}`),
  getWaCustomerContext: (id: string) =>
    request<{
      phone: string;
      customer_name: string;
      messages: Array<{
        id: string;
        direction: string;
        body: string;
        status: string;
        event_key: string | null;
        error_reason: string | null;
        created_at: string;
      }>;
    }>(`/admin/whatsapp/context/customer/${encodeURIComponent(id)}`),

  // ISR Revalidation Webhook (calls Next.js /api/revalidate in live mode)
  triggerRevalidate: async (paths: string[] = ['/', '/products']) => {
    if (USE_MOCKS) return { ok: true, mode: 'mock', paths };
    try {
      const res = await fetch(`${BASE_URL}/admin/revalidate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(useAuthStore.getState().token
            ? { Authorization: `Bearer ${useAuthStore.getState().token}` }
            : {}),
        },
        body: JSON.stringify({ paths }),
      });
      return res.json();
    } catch {
      return { ok: false };
    }
  },
};
