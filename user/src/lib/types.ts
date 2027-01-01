export interface PublicSettings {
  site_name: string;
  site_name_bn: string;
  logo: string;
  favicon: string;
  support_phone: string;
  support_email?: string;
  whatsapp_number: string;
  address: string;
  address_bn: string;
  facebook: string;
  delivery_charge_inside_dhaka_bdt: number;
  delivery_charge_outside_dhaka_bdt: number;
  free_delivery_threshold_bdt: number;
  delivery_eta_text: string;
  call_button_enabled?: boolean;
  hero_autoplay_sec?: number;
  maintenance_mode?: boolean;
  maintenance_message_bn?: string;
  maintenance_message_en?: string;
  ga4_enabled: boolean;
  ga4_measurement_id: string;
  gtm_enabled: boolean;
  google_tag_manager_id: string;
  meta_pixel_enabled: boolean;
  meta_pixel_id: string;
  gsc_verification: string;
  promo_bar: {
    enabled: boolean;
    text_bn: string;
    text_en: string;
    link: string;
    bg_color: string;
  };
  seo_title_bn: string;
  seo_title_en: string;
  seo_description_bn: string;
  seo_description_en: string;
  canonical_domain: string;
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
  slug: string;
  sku: string;
  category: string;
  category_slug: string;
  description_en: string;
  description_bn: string;
  base_price_bdt: number;
  compare_at_price_bdt: number | null;
  unit: string;
  featured: boolean;
  new_arrival: boolean;
  status: 'Active' | 'Archived';
  images: string[];
  image_alts?: Record<string, string>;
  variants: ProductVariant[];
  seo_title: string;
  seo_description: string;
  created_at: string;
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

export type DeliveryArea = 'inside_dhaka' | 'dhaka_suburb' | 'outside_dhaka';

export interface CreateOrderInput {
  customer_name: string;
  phone: string;
  address: string;
  area: DeliveryArea;
  items: Array<{ variant_id: string; qty: number }>;
  payment_method: 'cod';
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
  status: string;
}

export interface TrackOrderResponse {
  order_number: string;
  status: string;
  payment_status: string;
  area: DeliveryArea;
  total: number;
  delivery_charge: number;
  courier: string | null;
  tracking_code: string | null;
  created_at: string;
  timeline: Array<{ status: string; label: string; note?: string; timestamp: string }>;
  items: Array<{ product_name: string; size: string; qty: number; unit_price_bdt: number }>;
}
