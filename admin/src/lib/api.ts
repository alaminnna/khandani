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

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const token = useAuthStore.getState().token;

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

    if (res.status === 401 && path !== '/admin/login') {
      useAuthStore.getState().logout();
      toast.error('Session expired. Please sign in again.');
      throw new ApiError(401, 'UNAUTHORIZED', 'Unauthorized');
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
    if (
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      (err as { status: number }).status === 401 &&
      path !== '/admin/login'
    ) {
      useAuthStore.getState().logout();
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
  getOrders: (params?: { status?: string; search?: string; courier?: string; page?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.courier) q.set('courier', params.courier);
    if (params?.page) q.set('page', String(params.page));
    return request<PaginatedResponse<AdminOrder>>(`/admin/orders?${q.toString()}`);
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
  getCustomers: () => request<CustomerRecord[]>('/admin/customers'),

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
  createUser: (data: Partial<AdminUserAccount>) =>
    request<AdminUserAccount>('/admin/users', { method: 'POST', body: data }),
  updateUser: (id: string, data: Partial<AdminUserAccount>) =>
    request<AdminUserAccount>(`/admin/users/${id}`, { method: 'PATCH', body: data }),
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
