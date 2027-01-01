'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MessageSquare, ShieldCheck, Star } from 'lucide-react';
import { toast } from 'sonner';
import { useLangStore } from '@/stores/langStore';
import { cn } from '@/lib/utils';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://khandani.onrender.com/api/v1'
).replace(/\/+$/, '');

interface PublicReview {
  id: string;
  author_name: string;
  rating: number;
  body: string;
  admin_reply?: string | null;
  verified_buyer?: boolean;
  created_at: string;
}

interface ReviewSummary {
  count: number;
  verified_count?: number;
  average: number;
  distribution: Record<string, number>;
}

function formatReviewDate(iso: string, isEn: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ProductReviews({ slug }: { slug: string }) {
  const isEn = useLangStore((s) => s.lang === 'en');
  const [items, setItems] = useState<PublicReview[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({
    count: 0,
    verified_count: 0,
    average: 0,
    distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
  });
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`${API_BASE}/products/${encodeURIComponent(slug)}/reviews`, {
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        setItems(Array.isArray(d.items) ? d.items : []);
        if (d.summary) setSummary(d.summary);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1 || rating > 5) {
      toast.error(isEn ? 'Please select a star rating (1–5)' : 'অনুগ্রহ করে ১–৫ স্টার রেটিং নির্বাচন করুন');
      return;
    }
    if (name.trim().length < 2) {
      toast.error(isEn ? 'Please enter your name' : 'অনুগ্রহ করে আপনার নাম লিখুন');
      return;
    }
    if (body.trim().length < 5) {
      toast.error(isEn ? 'Please write at least 5 characters' : 'কমপক্ষে ৫ অক্ষরের রিভিউ লিখুন');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/products/${encodeURIComponent(slug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          author_name: name.trim(),
          phone: phone.trim() || undefined,
          rating,
          body: body.trim(),
          website,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || (isEn ? 'Could not submit review' : 'রিভিউ জমা দেওয়া যায়নি'));
      }
      setSubmittedMsg(
        isEn
          ? 'Thank you! Your review has been submitted and will appear after approval.'
          : data?.message || 'আপনার রিভিউটি জমা হয়েছে! যাচাইয়ের পর প্রকাশিত হবে।'
      );
      setName('');
      setPhone('');
      setBody('');
      setRating(0);
      setFormOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const verifiedCount =
    typeof summary.verified_count === 'number'
      ? summary.verified_count
      : items.filter((r) => r.verified_buyer).length;

  return (
    <section
      id="reviews"
      className="mt-10 rounded-3xl border border-border bg-card p-5 sm:p-8 font-bn space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-foreground">
            {isEn ? 'Customer Reviews' : 'গ্রাহকদের রিভিউ'}
          </h2>
          {loading ? (
            <div className="mt-1.5 h-4 w-52 animate-pulse rounded bg-muted" />
          ) : (
            <p className="text-xs sm:text-sm text-muted-foreground">
              {summary.count > 0
                ? isEn
                  ? `${summary.average.toFixed(1)} average from ${summary.count} review(s)${verifiedCount > 0 ? ` · ${verifiedCount} verified buyer(s)` : ''}`
                  : `${summary.count}টি রিভিউ — গড় ${summary.average.toFixed(1)} / ৫${verifiedCount > 0 ? ` · ${verifiedCount}জন ভেরিফায়েড ক্রেতা` : ''}`
                : isEn
                ? 'Be the first to share your experience.'
                : 'প্রথম রিভিউটি লিখে আপনার অভিজ্ঞতা শেয়ার করুন।'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setFormOpen((v) => !v);
            setSubmittedMsg('');
          }}
          className="inline-flex h-10 items-center justify-center rounded-xl bg-[#0B2E1F] px-4 text-xs sm:text-sm font-semibold text-[#FBF6EC] hover:bg-[#143d2c] transition-colors"
        >
          {formOpen
            ? isEn
              ? 'Close Form'
              : 'ফর্ম বন্ধ করুন'
            : isEn
            ? 'Write a Review'
            : 'রিভিউ লিখুন'}
        </button>
      </div>

      {submittedMsg && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-700/30 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-sm text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{submittedMsg}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground block">
              {isEn ? 'Your Rating *' : 'আপনার রেটিং *'}
            </label>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${n} star`}
                  aria-pressed={rating === n}
                  onClick={() => setRating(n)}
                  className="p-1 active:scale-95 transition-transform"
                >
                  <Star
                    className={cn(
                      'h-6 w-6',
                      n <= rating ? 'fill-[#D9A441] text-[#D9A441]' : 'text-muted-foreground/40'
                    )}
                  />
                </button>
              ))}
              {rating === 0 && (
                <span className="ml-2 text-[11px] text-muted-foreground">
                  {isEn ? 'Tap to rate' : 'রেটিং দিতে ট্যাপ করুন'}
                </span>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isEn ? 'Your name *' : 'আপনার নাম *'}
              className="h-11 rounded-xl border border-input bg-card px-3.5 text-sm outline-none focus:border-[#D9A441]"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={
                isEn
                  ? 'Order phone (optional, for Verified badge)'
                  : 'অর্ডার মোবাইল নম্বর (ঐচ্ছিক, ভেরিফায়েড ব্যাজের জন্য)'
              }
              className="h-11 rounded-xl border border-input bg-card px-3.5 text-sm font-mono outline-none focus:border-[#D9A441]"
            />
          </div>

          {/* Hidden honeypot for spam bots */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />

          <textarea
            required
            rows={3}
            maxLength={1000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={
              isEn
                ? 'Share how the oil quality, aroma, and delivery were...'
                : 'তেলের মান, ঘ্রাণ ও ডেলিভারি কেমন ছিল তা লিখুন...'
            }
            className="w-full rounded-xl border border-input bg-card p-3.5 text-sm outline-none focus:border-[#D9A441]"
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0B2E1F] px-6 text-sm font-semibold text-[#FBF6EC] hover:bg-[#143d2c] disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isEn ? 'Submit Review' : 'রিভিউ জমা দিন'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-20 rounded-2xl bg-muted/60 animate-pulse" />
          <div className="h-20 rounded-2xl bg-muted/60 animate-pulse" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {isEn
            ? 'No approved reviews yet. Tried Khandani Mustard Oil? Leave the first honest review!'
            : 'এখনো কোনো রিভিউ প্রকাশিত হয়নি। আপনি ব্যবহার করে থাকলে প্রথম রিভিউটি লিখুন!'}
        </div>
      ) : (
        <div className="space-y-4">
          {summary.count > 0 && (
            <div className="grid gap-4 sm:grid-cols-12 rounded-2xl border border-border bg-background/40 p-4">
              <div className="sm:col-span-3 flex flex-col items-center justify-center border-b sm:border-b-0 sm:border-r border-border pb-3 sm:pb-0">
                <p className="text-3xl font-extrabold tabular-nums text-foreground">
                  {summary.average.toFixed(1)}
                </p>
                <div className="flex items-center gap-0.5 text-[#D9A441] mt-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        'h-3.5 w-3.5',
                        i < Math.round(summary.average) ? 'fill-current' : 'text-muted-foreground/30'
                      )}
                    />
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {summary.count} {isEn ? 'review(s)' : 'টি রিভিউ'}
                </p>
              </div>
              <div className="sm:col-span-9 space-y-1.5 flex flex-col justify-center">
                {[5, 4, 3, 2, 1].map((star) => {
                  const cnt = summary.distribution[String(star)] || 0;
                  const pct = summary.count > 0 ? Math.round((cnt / summary.count) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-xs">
                      <span className="w-8 font-medium tabular-nums">{star} ★</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-[#D9A441]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right tabular-nums text-muted-foreground">
                        {cnt}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="divide-y divide-border">
            {items.map((r) => (
              <article key={r.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-foreground">{r.author_name}</span>
                    {r.verified_buyer && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                        <ShieldCheck className="h-3 w-3" />
                        {isEn ? 'Verified Buyer' : 'ভেরিফায়েড ক্রেতা'}
                      </span>
                    )}
                    {r.created_at && (
                      <span className="text-[11px] text-muted-foreground">
                        {formatReviewDate(r.created_at, isEn)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 text-[#D9A441]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={cn(
                          'h-3.5 w-3.5',
                          i < r.rating ? 'fill-current' : 'text-muted-foreground/30'
                        )}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{r.body}</p>
                {r.admin_reply && (
                  <div className="mt-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs space-y-0.5">
                    <p className="font-semibold text-foreground flex items-center gap-1.5">
                      <MessageSquare className="h-3 w-3" />
                      {isEn ? 'Khandani Food' : 'খানদানী ফুড'}
                    </p>
                    <p className="text-muted-foreground">{r.admin_reply}</p>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
