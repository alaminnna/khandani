import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, MessageSquare, Search, Star, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Textarea } from '@/components/ui/primitives';

type ReviewStatus = 'pending' | 'approved' | 'rejected';

export default function ReviewsPage() {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'all' | ReviewStatus>('pending');
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState<'all' | number>('all');
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});

  const { data: reviews = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-reviews'],
    queryFn: adminApi.getReviews,
    placeholderData: (prev) => prev,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin-reviews'] });
  };

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReviewStatus }) =>
      adminApi.updateReview(id, { status }),
    onSuccess: (_res, vars) => {
      toast.success(
        isEn
          ? `Review marked ${vars.status}`
          : `রিভিউ স্ট্যাটাস আপডেট হয়েছে: ${vars.status}`
      );
      invalidate();
    },
  });

  const replyMut = useMutation({
    mutationFn: ({ id, admin_reply }: { id: string; admin_reply: string }) =>
      adminApi.updateReview(id, { admin_reply }),
    onSuccess: (_res, vars) => {
      setReplyDraft((p) => ({ ...p, [vars.id]: '' }));
      toast.success(isEn ? 'Reply saved' : 'উত্তর সংরক্ষিত হয়েছে');
      invalidate();
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminApi.deleteReview(id),
    onSuccess: () => {
      toast.success(isEn ? 'Review deleted' : 'রিভিউ মুছে ফেলা হয়েছে');
      invalidate();
    },
  });

  const counts = useMemo(() => {
    const c = { all: reviews.length, pending: 0, approved: 0, rejected: 0 };
    for (const r of reviews) {
      if (r.status === 'pending') c.pending++;
      else if (r.status === 'approved') c.approved++;
      else if (r.status === 'rejected') c.rejected++;
    }
    return c;
  }, [reviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (tab !== 'all' && r.status !== tab) return false;
      if (ratingFilter !== 'all' && r.rating !== ratingFilter) return false;
      if (!q) return true;
      return (
        r.author_name.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q)
      );
    });
  }, [reviews, tab, ratingFilter, search]);

  const tabs: Array<{ key: 'all' | ReviewStatus; label: string }> = [
    { key: 'pending', label: isEn ? 'Pending' : 'পেন্ডিং' },
    { key: 'approved', label: isEn ? 'Approved' : 'অনুমোদিত' },
    { key: 'rejected', label: isEn ? 'Rejected' : 'বাতিল' },
    { key: 'all', label: isEn ? 'All' : 'সব' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Reviews Moderation' : 'রিভিউ মডারেশন'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Approve genuine customer reviews before they appear on product pages.'
              : 'পণ্যের পেজে দেখানোর আগে আসল গ্রাহকের রিভিউ যাচাই করুন। কোনো নকল রিভিউ নেই।'}
          </p>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                tab === t.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card hover:bg-muted'
              )}
            >
              {t.label}
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
                  tab === t.key ? 'bg-white/20' : 'bg-muted text-muted-foreground'
                )}
              >
                {counts[t.key]}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={String(ratingFilter)}
            onChange={(e) =>
              setRatingFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            aria-label="Filter by rating"
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
          >
            <option value="all">{isEn ? 'All ratings' : 'সব রেটিং'}</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} ★
              </option>
            ))}
          </select>
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search name, text, phone...' : 'নাম, লেখা বা ফোন খুঁজুন...'}
              className="pl-9"
            />
          </div>
        </div>
      </div>

      {/* States */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="adm-shimmer h-36 rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <Card className="p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-destructive">
            {isEn ? 'Could not load reviews' : 'রিভিউ লোড করা যায়নি'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
          </Button>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center space-y-1.5">
          <Star className="mx-auto h-8 w-8 text-muted-foreground/60" />
          <p className="font-semibold text-sm">
            {isEn ? 'No reviews in this tab yet' : 'এই ট্যাবে এখনো কোনো রিভিউ নেই'}
          </p>
          <p className="text-xs text-muted-foreground">
            {isEn
              ? 'Customer reviews submitted on product pages appear here for approval.'
              : 'প্রোডাক্ট পেজ থেকে গ্রাহকের পাঠানো রিভিউ এখানে যাচাইয়ের জন্য দেখা যাবে।'}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <Card key={r.id} className="p-5 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm">{r.author_name}</span>
                    {r.phone && (
                      <span className="font-mono text-xs text-muted-foreground">{r.phone}</span>
                    )}
                    <Badge
                      variant={
                        r.status === 'approved'
                          ? 'success'
                          : r.status === 'rejected'
                          ? 'danger'
                          : 'warning'
                      }
                      className="capitalize text-[10px]"
                    >
                      {r.status}
                    </Badge>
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

                <div className="flex flex-wrap items-center gap-1.5">
                  {r.status !== 'approved' && (
                    <Button
                      size="sm"
                      disabled={statusMut.isPending}
                      onClick={() => statusMut.mutate({ id: r.id, status: 'approved' })}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {isEn ? 'Approve' : 'অনুমোদন'}
                    </Button>
                  )}
                  {r.status !== 'rejected' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={statusMut.isPending}
                      onClick={() => statusMut.mutate({ id: r.id, status: 'rejected' })}
                    >
                      <X className="h-3.5 w-3.5" />
                      {isEn ? 'Reject' : 'বাতিল'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={deleteMut.isPending}
                    onClick={() => deleteMut.mutate(r.id)}
                    aria-label="Delete review"
                  >
                    {deleteMut.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-foreground/90">{r.body}</p>

              {r.admin_reply && (
                <div className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs space-y-0.5">
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <MessageSquare className="h-3 w-3" />
                    {isEn ? 'Store Reply' : 'দোকানের উত্তর'}
                  </p>
                  <p className="text-muted-foreground">{r.admin_reply}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Textarea
                  rows={1}
                  value={replyDraft[r.id] || ''}
                  onChange={(e) =>
                    setReplyDraft((p) => ({ ...p, [r.id]: e.target.value }))
                  }
                  placeholder={
                    isEn ? 'Write a public reply...' : 'গ্রাহকের জন্য উত্তর লিখুন...'
                  }
                  className="flex-1 min-w-[200px] min-h-[38px]"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={replyMut.isPending || !(replyDraft[r.id] || '').trim()}
                  onClick={() =>
                    replyMut.mutate({
                      id: r.id,
                      admin_reply: (replyDraft[r.id] || '').trim(),
                    })
                  }
                >
                  {isEn ? 'Save Reply' : 'উত্তর সেভ'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
