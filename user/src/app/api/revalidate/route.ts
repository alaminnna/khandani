import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-revalidate-secret');
  if (!secret || secret !== process.env.REVALIDATE_SECRET) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    tag?: string;
    path?: string;
    tags?: string[];
    paths?: string[];
  };
  const revalidatedTags: string[] = [];
  const revalidatedPaths: string[] = [];
  if (body.tag) {
    revalidateTag(body.tag);
    revalidatedTags.push(body.tag);
  }
  if (Array.isArray(body.tags)) {
    for (const t of body.tags) {
      if (typeof t === 'string' && t.trim()) {
        revalidateTag(t.trim());
        revalidatedTags.push(t.trim());
      }
    }
  }
  if (body.path) {
    revalidatePath(body.path);
    revalidatedPaths.push(body.path);
  }
  if (Array.isArray(body.paths)) {
    for (const p of body.paths) {
      if (typeof p === 'string' && p.trim()) {
        revalidatePath(p.trim());
        revalidatedPaths.push(p.trim());
      }
    }
  }
  return NextResponse.json({
    revalidated: true,
    tags: revalidatedTags,
    paths: revalidatedPaths,
    now: Date.now(),
  });
}
