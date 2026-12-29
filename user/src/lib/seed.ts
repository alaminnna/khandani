import type { Category, HeroSlide, Product, PublicSettings } from './types';

export const SEED_SETTINGS: PublicSettings = {
  site_name: 'Khandani Foods',
  site_name_bn: 'খানদানী ফুডস',
  logo: '/images/khandani-logo.png',
  favicon: '/images/khandani-logo.png',
  support_phone: '+880 18 9631 5082',
  whatsapp_number: '8801896315082',
  address: 'Dhaka, Bangladesh',
  address_bn: 'ঢাকা, বাংলাদেশ',
  facebook: 'https://www.facebook.com/food.khandani',
  delivery_charge_inside_dhaka_bdt: 60,
  delivery_charge_outside_dhaka_bdt: 120,
  free_delivery_threshold_bdt: 3000,
  delivery_eta_text: 'ঢাকায় ২৪ ঘণ্টা · ঢাকার বাইরে ৪৮–৭২ ঘণ্টা',
  ga4_enabled: true,
  ga4_measurement_id: 'G-CY0C2YLGVD',
  gtm_enabled: true,
  google_tag_manager_id: 'GTM-KMHWLN56',
  meta_pixel_enabled: false,
  meta_pixel_id: '',
  gsc_verification: '',
  promo_bar: {
    enabled: true,
    text_bn: '৳৩,০০০+ অর্ডারে ফ্রি ডেলিভারি — খাঁটি সরিষার তেল ও প্রিমিয়াম খেজুর',
    text_en: 'Free delivery on orders over ৳3,000',
    link: '/products',
    bg_color: '#18241B',
  },
  seo_title_bn: 'খানদানী ফুডস — খাঁটি সরিষার তেল ও প্রিমিয়াম খেজুর',
  seo_title_en: 'Khandani Foods — Pure Mustard Oil, Dates & Traditional Foods',
  seo_description_bn:
    'ঘানি ভাঙা খাঁটি সরিষার তেল, প্রিমিয়াম খেজুর ও ঐতিহ্যবাহী খাবার সারাদেশে ক্যাশ অন ডেলিভারিতে।',
  seo_description_en:
    'Authentic cold-pressed mustard oil with natural ঝাঁজ, premium dates, and traditional Bangladeshi pantry essentials with Cash on Delivery.',
  canonical_domain: process.env.NEXT_PUBLIC_SITE_URL || 'https://khandanifood.com',
};

export const SEED_CATEGORIES: Category[] = [
  { id: 'cat-mustard-oil', name: 'Mustard Oil', name_bn: 'সরিষার তেল', slug: 'mustard-oil', image: '/images/202611181035_product-1l-card.png', sort: 0, show_on_website: true },
  { id: 'cat-pure-honey', name: 'Pure Honey', name_bn: 'খাঁটি মধু', slug: 'pure-honey', image: null, sort: 1, show_on_website: true },
  { id: 'cat-ghee', name: 'Ghee', name_bn: 'ঘি', slug: 'ghee', image: null, sort: 2, show_on_website: true },
  { id: 'cat-natural-spices', name: 'Natural Spices', name_bn: 'প্রাকৃতিক মসলা', slug: 'natural-spices', image: null, sort: 3, show_on_website: true },
  { id: 'cat-dates', name: 'Dates', name_bn: 'খেজুর', slug: 'dates', image: '/images/202611170946_premiumDates.jpg', sort: 4, show_on_website: true },
];

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-premium-dates',
    name: 'Premium Dates',
    name_bn: 'প্রিমিয়াম খেজুর',
    slug: 'premium-dates',
    sku: 'SKU-1794721245075',
    category: 'Dates',
    category_slug: 'dates',
    description_en:
      'Premium quality dates, naturally sweet and rich in fiber. Perfect for daily nutrition and Ramadan. Handpicked and hygienically packed to preserve freshness.',
    description_bn:
      'প্রাকৃতিকভাবে মিষ্টি ও ফাইবারসমৃদ্ধ প্রিমিয়াম খেজুর। প্রতিদিনের পুষ্টি ও রমজানের জন্য সেরা, স্বাস্থ্যসম্মতভাবে প্যাক করা।',
    base_price_bdt: 1000,
    compare_at_price_bdt: 1200,
    unit: 'kg',
    featured: true,
    new_arrival: true,
    status: 'Active',
    images: ['/images/202611170946_premiumDates.jpg', '/images/202611151133_dates-pack.png'],
    image_alts: {
      '/images/202611170946_premiumDates.jpg': 'Khandani Foods Premium Dates (প্রিমিয়াম খেজুর)',
      '/images/202611151133_dates-pack.png': 'Khandani Foods Premium Dates hygiene pack',
    },
    seo_title: 'প্রিমিয়াম খেজুর (Premium Dates) — Khandani Foods',
    seo_description:
      'হাতে বাছাই করা প্রিমিয়াম খেজুর। ১ কেজি থেকে ১০ কেজি প্যাক সারাদেশে ক্যাশ অন ডেলিভারি।',
    created_at: '2026-11-17T09:46:00Z',
    variants: [
      { id: 'var-dates-1kg', product_id: 'prod-premium-dates', size: '1kg', price_bdt: 1000, compare_at_bdt: 1200, stock: 100, sku: 'SKU-1764751245075-1', image: '/images/202611170946_premiumDates.jpg' },
      { id: 'var-dates-2kg', product_id: 'prod-premium-dates', size: '2kg', price_bdt: 1900, compare_at_bdt: 2400, stock: 80, sku: 'SKU-1764751245075-2', image: '/images/202611151133_dates-pack.png' },
      { id: 'var-dates-3kg', product_id: 'prod-premium-dates', size: '3kg', price_bdt: 2800, compare_at_bdt: 3600, stock: 70, sku: 'SKU-1764751245075-3', image: '/images/202611151133_dates-pack.png' },
      { id: 'var-dates-4kg', product_id: 'prod-premium-dates', size: '4kg', price_bdt: 3700, compare_at_bdt: 4800, stock: 60, sku: 'SKU-1764751245075-4', image: '/images/202611151133_dates-pack.png' },
      { id: 'var-dates-5kg', product_id: 'prod-premium-dates', size: '5kg', price_bdt: 4600, compare_at_bdt: 6000, stock: 50, sku: 'SKU-1764751245075-5', image: '/images/202611151133_dates-pack.png' },
      { id: 'var-dates-10kg', product_id: 'prod-premium-dates', size: '10kg', price_bdt: 9000, compare_at_bdt: 12000, stock: 39, sku: 'SKU-1764751245075-6', image: '/images/202611151133_dates-pack.png' },
    ],
  },
  {
    id: 'prod-mustard-oil',
    name: 'Khandani Mustard Oil',
    name_bn: 'খাঁটি সরিষার তেল',
    slug: 'khandani-mustard-oil',
    sku: 'KF-OIL-MASTER',
    category: 'Mustard Oil',
    category_slug: 'mustard-oil',
    description_en:
      'Khandani Mustard Oil is made from carefully selected mustard seeds and cold-pressed using traditional methods to retain its natural pungency (ঝাঁজ), aroma, and nutrition. 100% pure and chemical-free, it enhances the authentic taste of Bengali cooking while supporting heart health and digestion.',
    description_bn:
      'বাছাইকৃত সরিষার দানা থেকে ঐতিহ্যবাহী ঘানিতে ভাঙা ১০০% খাঁটি ও কেমিক্যালমুক্ত সরিষার তেল। প্রাকৃতিক ঝাঁজ ও ঘ্রাণ অটুট থাকে।',
    base_price_bdt: 600,
    compare_at_price_bdt: 680,
    unit: 'L',
    featured: true,
    new_arrival: false,
    status: 'Active',
    images: [
      '/images/202611181035_product-1l-card.png',
      '/images/202611181036_product-2l-card.png',
      '/images/202611181036_product-5l-card.png',
    ],
    image_alts: {
      '/images/202611181035_product-1l-card.png': 'Khandani Mustard Oil 1 Liter bottle',
      '/images/202611181036_product-2l-card.png': 'Khandani Mustard Oil 2 Liter bottle',
      '/images/202611181036_product-5l-card.png': 'Khandani Mustard Oil 5 Liter jar',
    },
    seo_title: 'খাঁটি সরিষার তেল (Cold-Pressed Mustard Oil) — Khandani Foods',
    seo_description:
      'প্রাকৃতিক ঝাঁজযুক্ত ১০০% খাঁটি সরিষার তেল। ১ লিটার, ২ লিটার ও ৫ লিটার প্যাক সারাদেশে ক্যাশ অন ডেলিভারি।',
    created_at: '2026-11-18T10:35:00Z',
    variants: [
      { id: 'var-oil-1l', product_id: 'prod-mustard-oil', size: '1L', price_bdt: 300, compare_at_bdt: 340, stock: 37, sku: 'KF-OIL-1L', image: '/images/202611181035_product-1l-card.png' },
      { id: 'var-oil-2l', product_id: 'prod-mustard-oil', size: '2L', price_bdt: 600, compare_at_bdt: 680, stock: 90, sku: 'KF-OIL-2L', image: '/images/202611181036_product-2l-card.png' },
      { id: 'var-oil-5l', product_id: 'prod-mustard-oil', size: '5L', price_bdt: 1450, compare_at_bdt: 1700, stock: 88, sku: 'KF-OIL-5L', image: '/images/202611181036_product-5l-card.png' },
    ],
  },
];

export const SEED_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    badge_en: 'Cold-pressed · 100% pure · Chemical-free',
    badge_bn: 'ঘানি ভাঙা খাঁটি সরিষার তেল ও প্রিমিয়াম খেজুর',
    title_en: 'Mustard oil you can trust, with the ঝাঁজ you remember',
    title_bn: 'বিশ্বাসের খাঁটি সরিষার তেল, মনে থাকা সেই আসল ঝাঁজ',
    subtitle_en:
      'Made for families who care about quality and authentic taste. Order in minutes, pay cash on delivery.',
    subtitle_bn:
      'পরিবারের জন্য খাঁটি ও ঐতিহ্যবাহী স্বাদ। মাত্র ১ মিনিটে অর্ডার করুন, পণ্য হাতে পেয়ে টাকা দিন।',
    button_text_en: 'Order Now',
    button_text_bn: 'এখনই অর্ডার করুন',
    button_link: '/products',
    secondary_button_text_en: 'Track Order',
    secondary_button_text_bn: 'অর্ডার ট্র্যাক',
    secondary_button_link: '/track',
    text_align: 'left',
    overlay_opacity: 72,
    image: '/images/202612291111_hero-banner_optimized.jpg',
    order: 0,
    active: true,
  },
];
