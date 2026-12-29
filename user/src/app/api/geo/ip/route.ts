import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

// Simple in-memory IP cache (24h TTL)
const ipCache = new Map<string, { city: string; expiresAt: number }>();

export async function GET(req: NextRequest) {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim();

  // Skip private/local IPs immediately
  if (!ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
    return NextResponse.json({ ok: false, reason: 'local_ip' });
  }

  const cached = ipCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ok: true, city: cached.city, cached: true });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 800);

  try {
    const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,city,countryCode`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return NextResponse.json({ ok: false });
    const data = (await res.json()) as { status?: string; city?: string; countryCode?: string };
    if (data.status !== 'success' || data.countryCode !== 'BD' || !data.city) {
      return NextResponse.json({ ok: false });
    }
    ipCache.set(ip, { city: data.city, expiresAt: Date.now() + 24 * 3600 * 1000 });
    return NextResponse.json({ ok: true, city: data.city, cached: false });
  } catch {
    clearTimeout(timeout);
    return NextResponse.json({ ok: false });
  }
}
