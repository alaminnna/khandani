import { useMemo, useState } from 'react';
import { Check, MessageSquare, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Textarea } from '@/components/ui/primitives';

type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'spam';

interface ReviewRecord {
  id: string;
  product_name: string;
  author_name: string;
  phone: string;
  rating: number;
  text: string;
  status: ReviewStatus;
  verified_buyer: boolean;
  admin_reply?: string;
  created_at: string;
}

const REVIEWS_KEY = 'kf_admin_reviews_v1';
const SETTINGS_KEY = 'kf_review_settings_v1';

function loadReviews(): ReviewRecord[] {
  try {
    const raw = localStorage.getItem(REVIEWS_KEY);
    return raw ? (JSON.parse(raw) as ReviewRecord[]) : [];
  } catch {
    return [];
  }
}

export default function ReviewsPage() {
  const isEn = useIsEn();
  const [reviews, setReviews] = useState<ReviewRecord[]>(loadReviews);
  const [tab, setTab] = useState<'all' | ReviewStatus>('pending');
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw
        ? (JSON.parse(raw) as { autoApprove: boolean; verifiedOnly: boolean })
        : { autoApprove: false, verifiedOnly: true };
    } catch {
      return { autoApprove: false, verifiedOnly: true };
    }
  });

  const persist = (next: ReviewRecord[]) => {
    setReviews(next);
    try {
      localStorage.setItem(REVIEWS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const updateStatus = (id: string, status: ReviewStatus) => {
    persist(reviews.map((r) => (r.id === id ? { ...r, status } : r)));
    toast.success(isEn ? `Marked as ${status}` : `স্ট্যাটাস আপডেট হয়েছে: ${status}`);
  };

  const saveReply = (id: string) => {
    const text = (replyDraft[id] || '').trim();
    if (!text) return;
    persist(reviews.map((r) => (r.id === id ? { ...r, admin_reply: text } : r)));
    setReplyDraft((p) => ({ ...p, [id]: '' }));
    toast.success(isEn ? 'Reply saved' : 'উত্তর সংরক্ষিত হয়েছে');
  };

  const removeReview = (id: string) => {
    if (!confirm(isEn ? 'Delete this review?' : 'এই রিভিউটি মুছে ফেলবেন?')) return;
    persist(reviews.filter((r) => r.id !== id));
    toast.success(isEn ? 'Review deleted' : 'রিভিউ মুছে ফেলা হয়েছে');
  };

  const filtered = useMemo(
    () => (tab === 'all' ? reviews : reviews.filter((r) => r.status === tab)),
    [reviews, tab]
  );

  const toggleSetting = (key: 'autoApprove' | 'verifiedOnly') => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast.success(isEn ? 'Review setting updated' : 'রিভিউ সেটিংস আপডেট হয়েছে');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Reviews Moderation' : 'রিভিউ মডারেশন'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Approve real customer reviews before they appear on product pages. Zero fake reviews seeded.'
              : 'পণ্যের পেজে দেখানোর আগে আসল গ্রাহকের রিভিউ যাচাই করুন। কোনো নকল রিভিউ নেই।'}
          </p>
        </div>
      </div>

      {/* Policy Toggles */}
      <Card className="p-4 flex flex-wrap gap-5 shadow-soft">
        <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={settings.verifiedOnly}
            onChange={() => toggleSetting('verifiedOnly')}
            className="h-4 w-4 accent-[#0B2E1F]"
          />
          {isEn ? 'Verified buyers only badge' : 'ভেরিফায়েড ক্রেতা ব্যাজ দেখান'}
        </label>
        <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={settings.autoApprove}
            onChange={() => toggleSetting('autoApprove')}
            className="h-4 w-4 accent-[#0B2E1F]"
          />
          {isEn ? 'Auto-approve new reviews (off recommended)' : 'নতুন রিভিউ স্বয়ংক্রিয় অনুমোদন'}
        </label>
      </Card>

      {/* Filter Tabs */}
      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
        {(['pending', 'approved', 'rejected', 'spam', 'all'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors',
              tab === t
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t} ({t === 'all' ? reviews.length : reviews.filter((r) => r.status === t).length})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card className="p-12 text-center space-y-2 shadow-soft">
          <Star className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="font-bold">
            {isEn ? 'No reviews in this queue yet' : 'এই তালিকায় এখনো কোনো রিভিউ নেই'}
          </p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {isEn
              ? 'Customer reviews submitted from product pages will appear here for moderation. We never seed fake reviews or ratings.'
              : 'পণ্যের পেজ থেকে গ্রাহকের পাঠানো আসল রিভিউ এখানে জমা হবে।'}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <Card key={r.id} className="p-5 space-y-3 shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-sm flex items-center gap-2">
                    {r.author_name}
                    {r.verified_buyer && (
                      <Badge variant="success" className="gap-1">
                        <ShieldCheck className="h-3 w-3" /> Verified
                      </Badge>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.product_name} · <span className="font-mono">{r.phone}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[#D9A441]">
                  {Array.from({ length: r.rating }).map((_, i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-current" />
                  ))}
                </div>
              </div>

              <p className="text-sm leading-relaxed">{r.text}</p>

              {r.admin_reply && (
                <div className="rounded-xl bg-muted/60 p-3 text-xs">
                  <p className="font-bold text-primary dark:text-[#E3B341]">
                    {isEn ? 'Admin Reply:' : 'অ্যাডমিনের উত্তর:'}
                  </p>
                  <p className="mt-1">{r.admin_reply}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" className="rounded-xl gap-1" onClick={() => updateStatus(r.id, 'approved')}>
                  <Check className="h-3.5 w-3.5" /> Approve
                </Button>
                <Button size="sm" variant="outline" className="rounded-xl" onClick={() => updateStatus(r.id, 'rejected')}>
                  Reject
                </Button>
                <Button size="sm" variant="outline" className="rounded-xl" onClick={() => updateStatus(r.id, 'spam')}>
                  Spam
                </Button>
                <Button size="sm" variant="ghost" className="rounded-xl text-destructive" onClick={() => removeReview(r.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-border">
                <Label className="text-xs flex items-center gap-1">
                  <MessageSquare className="h-3 w-3" /> {isEn ? 'Reply to customer' : 'গ্রাহককে উত্তর দিন'}
                </Label>
                <div className="flex gap-2">
                  <Textarea
                    value={replyDraft[r.id] || ''}
                    onChange={(e) => setReplyDraft((p) => ({ ...p, [r.id]: e.target.value }))}
                    placeholder={isEn ? 'Thank you for your feedback...' : 'আপনার মতামতের জন্য ধন্যবাদ...'}
                    className="min-h-[42px] rounded-xl text-xs"
                  />
                  <Button size="sm" variant="outline" className="rounded-xl shrink-0" onClick={() => saveReply(r.id)}>
                    {isEn ? 'Send' : 'পাঠান'}
                  </Button>
                </div>
              </div>
              <Input type="hidden" value={r.id} readOnly />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
