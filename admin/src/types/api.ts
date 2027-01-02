export interface ApiErrorPayload {
  error: { code: string; message: string };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'shipped'
  | 'delivered'
  | 'returned'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'paid';
export type DeliveryArea = 'inside_dhaka' | 'dhaka_suburb' | 'outside_dhaka';
export type PaymentMethod = 'cod' | 'bkash_manual' | 'nagad_manual' | 'bkash_pgw' | 'nagad_pgw' | 'sslcommerz';
export type CourierProvider = 'steadfast' | 'pathao';
export type AdminRole = 'owner' | 'staff';
export type ProductStatus = 'Active' | 'Archived';
export type IntegrationStatus = 'connected' | 'not_configured' | 'error';

export interface SmsTemplates {
  confirmed: string;
  shipped: string;
  delivered: string;
  cancelled: string;
}

export interface SmsNotifications {
  order_placed: boolean;
  order_confirmed: boolean;
  order_cancelled: boolean;
}

export interface PromoBarSettings {
  enabled: boolean;
  text_en: string;
  text_bn: string;
  link: string;
  bg_color: string;
  start_at: string;
  end_at: string;
}

export interface PopupOfferSettings {
  enabled: boolean;
  image: string;
  text: string;
  link: string;
  delay_seconds: number;
  once_per_session: boolean;
}

export interface PublicSettings {
  site_name: string;
  site_name_bn: string;
  logo: string;
  favicon: string;
  support_phone: string;
  whatsapp_number: string;
  whatsapp_button_enabled: boolean;
  call_button_enabled: boolean;
  messenger_enabled: boolean;
  messenger_page_id: string;
  support_email: string;
  address: string;
  address_bn: string;
  business_hours: string;
  facebook: string;
  youtube: string;
  instagram: string;
  tiktok: string;
  delivery_charge_inside_dhaka_bdt: number;
  delivery_charge_outside_dhaka_bdt: number;
  free_delivery_threshold_bdt: number;
  delivery_eta_text: string;
  min_order_amount_bdt: number;
  max_qty_per_item: number;
  order_note_required: boolean;
  phone_otp_enabled: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  announcement_bar: string;
  // Public tracking IDs (never secrets)
  ga4_enabled: boolean;
  ga4_measurement_id: string;
  gtm_enabled: boolean;
  google_tag_manager_id: string;
  meta_pixel_enabled: boolean;
  meta_pixel_id: string;
  tiktok_pixel_enabled: boolean;
  tiktok_pixel_id: string;
  gsc_verification: string;
  clarity_id: string;
  hotjar_id: string;
  cookie_consent_enabled: boolean;
  custom_head_script: string;
  custom_body_script: string;
  // Marketing
  promo_bar: PromoBarSettings;
  popup_offer: PopupOfferSettings;
  // Payments (public display info only)
  payment_methods: {
    cod: boolean;
    advance_delivery_manual: boolean;
    bkash_manual_number: string;
    nagad_manual_number: string;
    bkash_pgw: boolean;
    nagad_pgw: boolean;
    sslcommerz: boolean;
  };
  // SEO defaults
  seo_title_en: string;
  seo_title_bn: string;
  seo_description_en: string;
  seo_description_bn: string;
  og_image: string;
  canonical_domain: string;
}

// Backwards-compatible alias
export type SiteSettings = PublicSettings & {
  hotline?: string;
  twitter_x?: string;
  admin_name?: string;
  sms_notifications?: SmsNotifications;
  sms_templates?: SmsTemplates;
  default_courier?: CourierProvider;
};

export interface IntegrationCardMeta {
  status: IntegrationStatus;
  last_tested_at: string | null;
  last_message: string;
}

export interface IntegrationsSettings {
  analytics: {
    ga4_enabled: boolean;
    ga4_measurement_id: string;
    ga4_meta: IntegrationCardMeta;
    gtm_enabled: boolean;
    gtm_container_id: string;
    gtm_meta: IntegrationCardMeta;
    meta_pixel_enabled: boolean;
    meta_pixel_id: string;
    meta_pixel_meta: IntegrationCardMeta;
    meta_capi_enabled: boolean;
    meta_capi_token_masked: string;
    meta_capi_token?: string;
    meta_capi_test_code: string;
    meta_capi_meta: IntegrationCardMeta;
    tiktok_pixel_enabled: boolean;
    tiktok_pixel_id: string;
    tiktok_pixel_meta: IntegrationCardMeta;
    gsc_verification: string;
    clarity_id: string;
    hotjar_id: string;
    cookie_consent_enabled: boolean;
    custom_head_script: string;
    custom_body_script: string;
  };
  courier: {
    default_courier: CourierProvider;
    auto_confirm: boolean;
    steadfast_enabled: boolean;
    steadfast_api_key_masked: string;
    steadfast_api_key?: string;
    steadfast_secret_masked: string;
    steadfast_secret?: string;
    steadfast_webhook_url: string;
    steadfast_webhook_token_masked: string;
    steadfast_webhook_token?: string;
    steadfast_cod_charge_pct: number;
    steadfast_balance_bdt: number;
    steadfast_meta: IntegrationCardMeta;
    pathao_enabled: boolean;
    pathao_client_id_masked: string;
    pathao_client_id?: string;
    pathao_client_secret_masked: string;
    pathao_client_secret?: string;
    pathao_merchant_email: string;
    pathao_store_id: string;
    pathao_stores: Array<{ id: string; name: string }>;
    pathao_webhook_url: string;
    pathao_webhook_secret_masked: string;
    pathao_webhook_secret?: string;
    pathao_sandbox: boolean;
    pathao_cod_charge_pct: number;
    pathao_balance_bdt: number;
    pathao_meta: IntegrationCardMeta;
  };
  sms: {
    enabled: boolean;
    provider: 'generic_http' | 'ssl_wireless' | 'bulksmsbd';
    api_url: string;
    api_key_masked: string;
    api_key?: string;
    sender_id: string;
    balance_bdt: number | null;
    templates: SmsTemplates;
    notifications: SmsNotifications;
    meta: IntegrationCardMeta;
  };
  payments: {
    cod_enabled: boolean;
    advance_delivery_manual_enabled: boolean;
    bkash_manual_number: string;
    nagad_manual_number: string;
    bkash_pgw_enabled: boolean;
    bkash_pgw_sandbox: boolean;
    bkash_app_key_masked: string;
    bkash_app_key?: string;
    bkash_app_secret_masked: string;
    bkash_app_secret?: string;
    bkash_username: string;
    bkash_password_masked: string;
    bkash_password?: string;
    bkash_meta: IntegrationCardMeta;
    nagad_enabled: boolean;
    nagad_merchant_id: string;
    nagad_public_key_masked: string;
    nagad_public_key?: string;
    nagad_private_key_masked: string;
    nagad_private_key?: string;
    nagad_meta: IntegrationCardMeta;
    sslcommerz_enabled: boolean;
    sslcommerz_sandbox: boolean;
    sslcommerz_store_id_masked: string;
    sslcommerz_store_id?: string;
    sslcommerz_store_password_masked: string;
    sslcommerz_store_password?: string;
    sslcommerz_meta: IntegrationCardMeta;
  };
  marketing: {
    facebook: string;
    messenger_enabled: boolean;
    messenger_page_id: string;
    whatsapp_number: string;
    whatsapp_button_enabled: boolean;
    call_button_enabled: boolean;
    promo_bar: PromoBarSettings;
    popup_offer: PopupOfferSettings;
  };
  seo: {
    default_title_en: string;
    default_title_bn: string;
    default_description_en: string;
    default_description_bn: string;
    og_image: string;
    favicon: string;
    robots_txt: string;
    sitemap_url: string;
    canonical_domain: string;
  };
  store: {
    site_name: string;
    site_name_bn: string;
    logo: string;
    favicon: string;
    phone: string;
    whatsapp: string;
    email: string;
    address: string;
    address_bn: string;
    facebook: string;
    youtube: string;
    instagram: string;
    tiktok: string;
    delivery_inside_dhaka_bdt: number;
    delivery_outside_dhaka_bdt: number;
    free_delivery_threshold_bdt: number;
    delivery_eta_text: string;
    min_order_amount_bdt: number;
    max_qty_per_item: number;
    order_note_required: boolean;
    phone_otp_enabled: boolean;
    maintenance_mode: boolean;
    maintenance_message: string;
    announcement_bar: string;
  };
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'flat';
  value: number;
  min_order_bdt: number;
  expiry_date: string;
  usage_limit: number;
  used_count: number;
  active: boolean;
}

export interface CouponValidateResponse {
  valid: boolean;
  code: string;
  discount_bdt: number;
  message: string;
}

export interface AdminPermissionSet {
  orders: boolean;
  products: boolean;
  inventory: boolean;
  reports: boolean;
  settings_view: boolean;
  settings_edit: boolean;
}

export interface AdminUserAccount {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  permissions: AdminPermissionSet;
  last_login_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  role: AdminRole;
  action: string;
  target: string;
  ip: string;
  created_at: string;
}

export interface EcommerceEventInput {
  event_id: string;
  event_name:
    | 'PageView'
    | 'ViewContent'
    | 'Search'
    | 'AddToCart'
    | 'InitiateCheckout'
    | 'AddPaymentInfo'
    | 'Purchase';
  content_ids?: string[];
  value?: number;
  currency?: 'BDT';
  order_id?: string;
  search_string?: string;
  page_url?: string;
  items?: Array<{ id: string; name: string; price: number; quantity: number }>;
}

export interface Category {
  id: string;
  name: string;
  name_bn: string;
  slug: string;
  image: string | null;
  sort: number;
  show_on_website: boolean;
  product_count?: number;
  active_count?: number;
  archived_count?: number;
  total_count?: number;
  seo_title?: string;
  seo_description?: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  size: string;
  price_bdt: number;
  compare_at_bdt: number | null;
  stock: number;
  sku: string;
  weight_kg?: number;
  image?: string;
}

export interface Product {
  id: string;
  name: string;
  name_bn: string;
  slug: string | null;
  sku: string;
  category: string;
  category_slug: string;
  description_en: string;
  description_bn: string;
  base_price_bdt: number;
  compare_at_price_bdt: number | null;
  unit: string;
  weight: number;
  featured: boolean;
  new_arrival: boolean;
  status: ProductStatus;
  images: string[];
  image_alts?: Record<string, string>;
  variants: ProductVariant[];
  tags: string[];
  seo_title: string;
  seo_description: string;
  note?: string;
  created_at: string;
}

export interface ProductDetailResponse {
  product: Product;
  related: Product[];
}

export interface HeroSlide {
  id: string;
  badge_en?: string;
  badge_bn?: string;
  title_en: string;
  title_bn: string;
  subtitle_en: string;
  subtitle_bn: string;
  button_text_en: string;
  button_text_bn: string;
  button_link: string;
  secondary_button_text_en?: string;
  secondary_button_text_bn?: string;
  secondary_button_link?: string;
  text_align?: 'left' | 'center';
  overlay_opacity?: number;
  image: string;
  order: number;
  active: boolean;
}

export interface CreateOrderItemInput {
  variant_id: string;
  qty: number;
}

export interface CreateOrderInput {
  customer_name: string;
  phone: string;
  address: string;
  area: DeliveryArea;
  items: CreateOrderItemInput[];
  payment_method: PaymentMethod;
  transaction_id?: string;
  coupon_code?: string;
  idempotency_key?: string;
  note?: string;
}

export interface CreateOrderResponse {
  order_number: string;
  subtotal: number;
  discount: number;
  delivery_charge: number;
  total: number;
  status: OrderStatus;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  label: string;
  note?: string;
  timestamp: string;
}

export interface TrackOrderResponse {
  order_number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  area: DeliveryArea;
  total: number;
  delivery_charge: number;
  courier: CourierProvider | null;
  tracking_code: string | null;
  created_at: string;
  timeline: OrderTimelineEvent[];
  items: Array<{
    product_name: string;
    size: string;
    qty: number;
    unit_price_bdt: number;
  }>;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  must_change_password?: boolean;
}

export interface LoginResponse {
  token: string;
  user: AdminUser;
}

export interface OrderItem {
  id: string;
  product_id: string;
  product_name: string;
  variant_id: string;
  size: string;
  sku: string;
  unit_price_bdt: number;
  qty: number;
  line_total_bdt: number;
  image?: string;
}

export interface OrderNote {
  id: string;
  author: string;
  text: string;
  created_at: string;
}

export interface AdminOrder {
  id: string;
  order_number: string;
  customer_id: string;
  customer_name: string;
  phone: string;
  address: string;
  area: DeliveryArea;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  transaction_id?: string;
  coupon_code?: string;
  discount_bdt?: number;
  subtotal: number;
  delivery_charge: number;
  total: number;
  note: string;
  courier: CourierProvider | null;
  consignment_id: string | null;
  tracking_code: string | null;
  is_blacklisted?: boolean;
  is_mock?: boolean;
  is_duplicate_warning?: boolean;
  customer_history?: { orders: number; returns: number };
  items: OrderItem[];
  timeline: OrderTimelineEvent[];
  notes: OrderNote[];
  created_at: string;
  updated_at: string;
}

export interface SalesPoint {
  date: string;
  sales: number;
  orders: number;
}

export interface CourierStatus {
  provider: CourierProvider;
  label: string;
  connected: boolean;
  api_key_masked: string;
  balance_bdt: number;
  active_consignments: number;
  success_rate: number;
  is_default: boolean;
}

export interface DashboardData {
  today_orders: number;
  today_sales: number;
  pending_count: number;
  delivered_count: number;
  series_7d: SalesPoint[];
  series_30d: SalesPoint[];
  top_products: Array<{
    product_id: string;
    name: string;
    image: string;
    units_sold: number;
    revenue_bdt: number;
  }>;
  low_stock: Array<{
    variant_id: string;
    product_name: string;
    size: string;
    sku: string;
    stock: number;
  }>;
  courier_balances: CourierStatus[];
  recent_orders: AdminOrder[];
}

export interface MediaItem {
  id: string;
  filename: string;
  url: string;
  size_bytes: number;
  mime_type: string;
  width?: number | null;
  height?: number | null;
  alt?: string;
  used_in?: string[];
  uploaded_at: string;
}

export interface InventoryAdjustment {
  id: string;
  variant_id: string;
  product_name: string;
  size: string;
  sku: string;
  delta: number;
  previous_stock: number;
  new_stock: number;
  reason: string;
  actor: string;
  created_at: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address: string;
  area: DeliveryArea;
  notes?: string;
  tags?: string;
  order_count: number;
  active_order_count?: number;
  total_orders?: number;
  delivered_count?: number;
  returned_count?: number;
  cancelled_count?: number;
  total_spent_bdt: number;
  delivered_spent_bdt?: number;
  active_spent_bdt?: number;
  return_count: number;
  blacklisted: boolean;
  deleted_at?: string | null;
  last_order_at: string;
}

export interface CustomerDetailResponse {
  customer: CustomerRecord;
  orders: Array<{
    id: string;
    order_number: string;
    status: OrderStatus;
    address: string;
    area: DeliveryArea;
    subtotal: number;
    delivery_charge: number;
    total: number;
    created_at: string;
  }>;
  addresses: Array<{
    address: string;
    area: DeliveryArea;
    last_used_at: string;
    count: number;
  }>;
  reviews: Array<{
    id: string;
    product_id: string;
    product_name: string;
    rating: number;
    comment: string;
    status: 'pending' | 'approved' | 'rejected';
    owner_reply: string | null;
    verified_buyer: boolean;
    created_at: string;
  }>;
  duplicates: Array<{
    id: string;
    name: string;
    phone: string;
  }>;
}

export interface ReportsData {
  sales_by_day: SalesPoint[];
  by_product: Array<{ name: string; units: number; revenue_bdt: number }>;
  by_area: Array<{ area: string; orders: number; revenue_bdt: number }>;
  return_rate_pct: number;
  courier_success_rate: Array<{ courier: string; total: number; delivered: number; returned: number; rate_pct: number }>;
  total_revenue_bdt: number;
  total_orders: number;
}

export interface ConsignmentRecord {
  consignment_id: string;
  order_number: string;
  courier: CourierProvider;
  tracking_code: string;
  customer_name: string;
  phone: string;
  cod_amount: number;
  status: OrderStatus;
  created_at: string;
}
