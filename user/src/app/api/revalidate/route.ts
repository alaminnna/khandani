import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-revalidate-secret');
  if (!secret || secret !== process.env.REVALIDATE_SECRET) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { tag?: string; path?: string };
  if (body.tag) revalidateTag(body.tag);
  if (body.path) revalidatePath(body.path);
  return NextResponse.json({ revalidated: true, now: Date.now() });
}
