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

const MEDIA_CDN_BASE = (
  process.env.NEXT_PUBLIC_MEDIA_CDN_BASE || 'https://cdn.khandanifood.bd'
).replace(/\/+$/, '');

function cdnMediaUrl(pathOrFilename: string): string {
  const filename = pathOrFilename.split('?')[0].replace(/^\/+/, '').replace(/^images\//, '').split('/').filter(Boolean).pop() || pathOrFilename;
  return `${MEDIA_CDN_BASE}/api/v1/media/${encodeURIComponent(filename)}`;
}

export function assetUrl(path: string | null | undefined): string {
  if (!path) return '/images/202611181035_product-1l-card.png';
  const trimmed = path.trim();
  if (!trimmed) return '/images/202611181035_product-1l-card.png';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const u = new URL(trimmed);
      if (
        u.hostname.endsWith('.r2.dev') ||
        u.hostname === 'api.khandanifood.bd' ||
        u.hostname === 'api.khandanifood.com'
      ) {
        const filename = u.pathname.split('/').filter(Boolean).pop();
        if (filename) return cdnMediaUrl(filename);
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
    return cdnMediaUrl(clean.slice('api/v1/media/'.length));
  }
  if (clean.startsWith('media/')) {
    return cdnMediaUrl(clean.slice('media/'.length));
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  return clean.startsWith('images/') ? `/${clean}` : `/images/${clean}`;
}
