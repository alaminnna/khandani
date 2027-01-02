import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString('en-BD')}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-BD', {
    timeZone: 'Asia/Dhaka',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-BD', {
    timeZone: 'Asia/Dhaka',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function isPendingOverHours(iso: string, hours = 2): boolean {
  return Date.now() - new Date(iso).getTime() > hours * 3600 * 1000;
}

const MEDIA_CDN_BASE = (
  import.meta.env.VITE_MEDIA_CDN_BASE || 'https://cdn.khandanifood.bd'
).replace(/\/+$/, '');

export function mediaProxyUrl(filenameOrUrl: string | null | undefined): string {
  if (!filenameOrUrl) return '/images/khandani-logo.png';
  const clean = filenameOrUrl.split('?')[0].split('/').filter(Boolean).pop() || '';
  if (!clean) return '/images/khandani-logo.png';
  return `${MEDIA_CDN_BASE}/api/v1/media/${encodeURIComponent(clean)}`;
}

export function assetUrl(path: string | null | undefined): string {
  if (!path) return '/images/khandani-logo.png';
  if (path.startsWith('http://') || path.startsWith('https://')) {
    try {
      const u = new URL(path);
      if (
        u.hostname.endsWith('.r2.dev') ||
        u.hostname === 'api.khandanifood.bd' ||
        u.hostname === 'api.khandanifood.com'
      ) {
        const filename = u.pathname.split('/').filter(Boolean).pop();
        if (filename) return `${MEDIA_CDN_BASE}/api/v1/media/${encodeURIComponent(filename)}`;
      }
    } catch {
      // fall through
    }
    return path;
  }
  if (path.startsWith('data:')) {
    return path;
  }
  const clean = path.replace(/^\/+/, '');
  if (clean.startsWith('api/v1/media/')) {
    const filename = clean.slice('api/v1/media/'.length);
    return `${MEDIA_CDN_BASE}/api/v1/media/${encodeURIComponent(filename)}`;
  }
  return clean.startsWith('images/') ? `/${clean}` : `/images/${clean}`;
}

export function downloadCsv(filename: string, rows: Array<Record<string, string | number | boolean | null | undefined>>) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
