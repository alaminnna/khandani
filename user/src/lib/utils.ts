import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBdt(amount: number): string {
  return `৳${Math.round(amount).toLocaleString('en-BD')}`;
}

export function isValidBdPhone(phone: string): boolean {
  return /^01[3-9]\d{8}$/.test(phone.replace(/[^\d]/g, ''));
}

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');

export function assetUrl(path: string | null | undefined): string {
  if (!path) return '/images/202611181035_product-1l-card.png';
  const trimmed = path.trim();
  if (!trimmed) return '/images/202611181035_product-1l-card.png';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const u = new URL(trimmed);
      if (u.hostname.endsWith('.r2.dev')) {
        const filename = u.pathname.split('/').filter(Boolean).pop();
        if (filename) return `${API_BASE}/media/${encodeURIComponent(filename)}`;
      }
    } catch {
      // fall through
    }
    return trimmed;
  }
  if (trimmed.startsWith('data:')) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\/+/, '');
  if (clean.startsWith('api/v1/media/')) {
    const filename = clean.slice('api/v1/media/'.length);
    return `${API_BASE}/media/${encodeURIComponent(filename)}`;
  }
  if (clean.startsWith('media/')) {
    const filename = clean.slice('media/'.length);
    return `${API_BASE}/media/${encodeURIComponent(filename)}`;
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  return clean.startsWith('images/') ? `/${clean}` : `/images/${clean}`;
}
