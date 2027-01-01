import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Edit2,
  Loader2,
  MessageSquare,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Textarea } from '@/components/ui/primitives';

type ReviewStatus = 'pending' | 'approved' | 'rejected';

type AdminReview = Awaited<ReturnType<typeof adminApi.getReviews>>[number];

export default function ReviewsPage() {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'all' | ReviewStatus>('pending');
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState<'all' | number>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);

  const { data: reviews = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-reviews'],
    queryFn: adminApi.getReviews,
  });

  const { data: products = [] } = useQuery({
    queryKey: ['admin-products'],
    queryFn: adminApi.getProducts,
  });

  const syncReviews = async () => {
    await qc.invalidateQueries({ queryKey: ['admin-reviews'] });
    await qc.refetchQueries({ queryKey: ['admin-reviews'] });
  };

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReviewStatus }) =>
      adminApi.updateReview(id, { status }),
    onSuccess: async (_res, vars) => {
      qc.setQueryData<AdminReview[]>(['admin-reviews'], (old) =>
        (old ?? []).map((r) => (r.id === vars.id ? { ...r, status: vars.status } : r))
      );
      setSelectedIds((prev) => prev.filter((x) => x !== vars.id));
      toast.success(
        isEn
          ? `Review marked ${vars.status}`
          : `রিভিউ স্ট্যাটাস আপডেট হয়েছে: ${vars.status}`
      );
      await syncReviews();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Failed to update review' : 'রিভিউ আপডেট করা যায়নি');
    },
  });

  const bulkStatusMut = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: ReviewStatus }) => {
      await Promise.all(ids.map((id) => adminApi.updateReview(id, { status })));
      return { ids, status };
    },
    onSuccess: async ({ ids, status }) => {
      const idSet = new Set(ids);
      qc.setQueryData<AdminReview[]>(['admin-reviews'], (old) =>
        (old ?? []).map((r) => (idSet.has(r.id) ? { ...r, status } : r))
      );
      setSelectedIds([]);
      toast.success(
        isEn
          ? `${ids.length} review(s) marked ${status}`
          : `${ids.length}টি রিভিউ ${status} করা হয়েছে`
      );
      await syncReviews();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Bulk action failed' : 'বাল্ক অ্যাকশন ব্যর্থ হয়েছে');
    },
  });

  const replyMut = useMutation({
    mutationFn: ({ id, admin_reply }: { id: string; admin_reply: string }) =>
      adminApi.updateReview(id, { admin_reply }),
    onSuccess: async (_res, vars) => {
      const nextReply = vars.admin_reply.trim() ? vars.admin_reply.trim() : null;
      qc.setQueryData<AdminReview[]>(['admin-reviews'], (old) =>
        (old ?? []).map((r) => (r.id === vars.id ? { ...r, admin_reply: nextReply } : r))
      );
      setReplyDraft((p) => ({ ...p, [vars.id]: '' }));
      setEditingReplyId((cur) => (cur === vars.id ? null : cur));
      toast.success(
        nextReply
          ? isEn
            ? 'Reply saved'
            : 'উত্তর সংরক্ষিত হয়েছে'
          : isEn
          ? 'Reply deleted'
          : 'উত্তর মুছে ফেলা হয়েছে'
      );
      await syncReviews();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Failed to save reply' : 'উত্তর সেভ করা যায়নি');
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminApi.deleteReview(id),
    onSuccess: async (_res, id) => {
      qc.setQueryData<AdminReview[]>(['admin-reviews'], (old) =>
        (old ?? []).filter((r) => r.id !== id)
      );
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast.success(isEn ? 'Review deleted' : 'রিভিউ মুছে ফেলা হয়েছে');
      await syncReviews();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Failed to delete review' : 'রিভিউ মোছা যায়নি');
    },
  });

  const productOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) map.set(p.id, p.name);
    for (const r of reviews) {
      if (r.product_id && !map.has(r.product_id)) {
        map.set(r.product_id, r.product_name || r.product_id);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [products, reviews]);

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
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return reviews.filter((r) => {
      if (tab !== 'all' && r.status !== tab) return false;
      if (ratingFilter !== 'all' && r.rating !== ratingFilter) return false;
      if (productFilter !== 'all' && r.product_id !== productFilter) return false;
      if (tokens.length === 0) return true;
      const hay = `${r.author_name} ${r.body} ${r.phone || ''} ${r.product_name || ''}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [reviews, tab, ratingFilter, productFilter, search]);

  const filteredIds = useMemo(() => filtered.map((r) => r.id), [filtered]);
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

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

      {/* Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setSelectedIds([]);
              }}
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
            value={productFilter}
            onChange={(e) => {
              setProductFilter(e.target.value);
              setSelectedIds([]);
            }}
            aria-label={isEn ? 'Filter by product' : 'পণ্য অনুযায়ী ফিল্টার'}
            className="h-9 max-w-[200px] rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
          >
            <option value="all">{isEn ? 'All products' : 'সব পণ্য'}</option>
            {productOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={String(ratingFilter)}
            onChange={(e) =>
              setRatingFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            aria-label={isEn ? 'Filter by rating' : 'রেটিং অনুযায়ী ফিল্টার'}
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium"
          >
            <option value="all">{isEn ? 'All ratings' : 'সব রেটিং'}</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} ★
              </option>
            ))}
          </select>
          <div className="relative flex-1 sm:w-56">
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

      {/* Bulk Action Bar */}
      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
          <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAll}
              className="h-4 w-4 rounded border-input"
            />
            <span>
              {selectedIds.length > 0
                ? isEn
                  ? `${selectedIds.length} selected`
                  : `${selectedIds.length}টি নির্বাচিত`
                : isEn
                ? `Select all (${filtered.length})`
                : `সব নির্বাচন (${filtered.length})`}
            </span>
          </label>
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={bulkStatusMut.isPending}
                onClick={() => bulkStatusMut.mutate({ ids: selectedIds, status: 'approved' })}
              >
                <Check className="h-3.5 w-3.5" />
                {isEn ? 'Bulk Approve' : 'একসাথে অনুমোদন'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={bulkStatusMut.isPending}
                onClick={() => bulkStatusMut.mutate({ ids: selectedIds, status: 'rejected' })}
              >
                <X className="h-3.5 w-3.5" />
                {isEn ? 'Bulk Reject' : 'একসাথে বাতিল'}
              </Button>
            </div>
          )}
        </div>
      )}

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
          {filtered.map((r) => {
            const hasReply = Boolean(r.admin_reply && r.admin_reply.trim());
            const isEditingReply = editingReplyId === r.id;
            const checked = selectedIds.includes(r.id);

            return (
              <Card key={r.id} className={cn('p-5 space-y-3.5', checked && 'ring-2 ring-primary/40')}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(r.id)}
                      aria-label={isEn ? `Select review by ${r.author_name}` : `${r.author_name}-এর রিভিউ নির্বাচন করুন`}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-input"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm">{r.author_name}</span>
                        {r.phone && (
                          <span className="font-mono text-xs text-muted-foreground">{r.phone}</span>
                        )}
                        {r.verified_buyer && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <ShieldCheck className="h-3 w-3" />
                            {isEn ? 'Verified Buyer' : 'ভেরিফায়েড ক্রেতা'}
                          </span>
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
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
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
                        {r.product_name && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground/80">
                            {r.product_name}
                          </span>
                        )}
                        {r.created_at && <span>{formatDateTime(r.created_at)}</span>}
                      </div>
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
                      aria-label={isEn ? 'Delete review' : 'রিভিউ মুছে ফেলুন'}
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

                {hasReply && !isEditingReply && (
                  <div className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-foreground flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5" />
                        {isEn ? 'Owner Reply' : 'মালিকের উত্তর'}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReplyId(r.id);
                            setReplyDraft((p) => ({ ...p, [r.id]: r.admin_reply || '' }));
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
                        >
                          <Edit2 className="h-3 w-3" />
                          {isEn ? 'Edit' : 'সম্পাদনা'}
                        </button>
                        <button
                          type="button"
                          disabled={replyMut.isPending}
                          onClick={() => replyMut.mutate({ id: r.id, admin_reply: '' })}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          {isEn ? 'Delete Reply' : 'উত্তর মুছুন'}
                        </button>
                      </div>
                    </div>
                    <p className="text-foreground/80 whitespace-pre-wrap">{r.admin_reply}</p>
                  </div>
                )}

                {(!hasReply || isEditingReply) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Textarea
                      rows={1}
                      value={replyDraft[r.id] ?? ''}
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
                      {replyMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {isEditingReply
                        ? isEn
                          ? 'Update Reply'
                          : 'উত্তর আপডেট'
                        : isEn
                        ? 'Save Reply'
                        : 'উত্তর সেভ'}
                    </Button>
                    {isEditingReply && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingReplyId(null);
                          setReplyDraft((p) => ({ ...p, [r.id]: '' }));
                        }}
                      >
                        {isEn ? 'Cancel' : 'বাতিল'}
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
