import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  Edit,
  GitMerge,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  ShoppingBag,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { formatBdt, formatDate, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import type { DeliveryArea } from '@/types/api';
import { Button } from '@/components/ui/button';
import { WhatsAppContextPanel } from '@/components/WhatsAppContextPanel';
import {
  Badge,
  Card,
  Input,
  Label,
  Modal,
  Skeleton,
  StatusBadge,
  Textarea,
} from '@/components/ui/primitives';

function areaLabel(area: string | undefined, isEn: boolean): string {
  if (area === 'inside_dhaka') return isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে';
  if (area === 'dhaka_suburb') return isEn ? 'Dhaka Suburb' : 'ঢাকা উপশহর';
  return isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে';
}

export default function CustomerDetailPage() {
  const { id = '' } = useParams();
  const isEn = useIsEn();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const isOwner = role === 'owner';

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    area: 'inside_dhaka' as DeliveryArea,
    notes: '',
    tags: '',
    is_blacklisted: false,
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; reply: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-customer', id],
    queryFn: () => adminApi.getCustomer(id),
    enabled: Boolean(id),
  });

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-customer', id] }),
      qc.invalidateQueries({ queryKey: ['admin-customers'] }),
    ]);
  };

  const updateMut = useMutation({
    mutationFn: () => adminApi.updateCustomer(id, editForm),
    onSuccess: async () => {
      toast.success(isEn ? 'Customer updated' : 'গ্রাহকের তথ্য আপডেট হয়েছে');
      setEditOpen(false);
      await refresh();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Update failed' : 'আপডেট ব্যর্থ');
    },
  });

  const deleteMut = useMutation({
    mutationFn: () => adminApi.deleteCustomer(id),
    onSuccess: async (res) => {
      toast.success(
        res.mode === 'soft_deleted'
          ? isEn
            ? `Customer soft-deleted (${res.order_count} orders kept)`
            : `গ্রাহক সফট-ডিলিট হয়েছে (${res.order_count}টি অর্ডার সংরক্ষিত)`
          : isEn
          ? 'Customer deleted'
          : 'গ্রাহক মুছে ফেলা হয়েছে'
      );
      setDeleteOpen(false);
      setConfirmText('');
      await qc.invalidateQueries({ queryKey: ['admin-customers'] });
      if (res.mode === 'hard_deleted') {
        navigate('/customers');
      } else {
        await refresh();
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Delete failed' : 'মুছে ফেলা যায়নি');
    },
  });

  const restoreMut = useMutation({
    mutationFn: () => adminApi.restoreCustomer(id),
    onSuccess: async () => {
      toast.success(isEn ? 'Customer restored' : 'গ্রাহক পুনরুদ্ধার হয়েছে');
      await refresh();
    },
  });

  const mergeMut = useMutation({
    mutationFn: (dupIds: string[]) => adminApi.mergeCustomers(data!.customer.id, dupIds),
    onSuccess: async (res) => {
      toast.success(
        isEn
          ? `Merged ${res.merged_count} duplicate(s)`
          : `${res.merged_count}টি ডুপ্লিকেট একত্রিত হয়েছে`
      );
      await refresh();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Merge failed' : 'মার্জ ব্যর্থ');
    },
  });

  const reviewMut = useMutation({
    mutationFn: (args: { rid: string; patch: { status?: 'approved' | 'rejected'; owner_reply?: string | null } }) =>
      adminApi.updateReview(args.rid, args.patch),
    onSuccess: async () => {
      toast.success(isEn ? 'Review updated' : 'রিভিউ আপডেট হয়েছে');
      setReplyTarget(null);
      await refresh();
    },
  });

  const deleteReviewMut = useMutation({
    mutationFn: (rid: string) => adminApi.deleteReview(rid),
    onSuccess: async () => {
      toast.success(isEn ? 'Review deleted' : 'রিভিউ মুছে ফেলা হয়েছে');
      await refresh();
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card className="p-10 text-center space-y-3">
        <p className="font-semibold">
          {isEn ? 'Customer not found.' : 'গ্রাহক খুঁজে পাওয়া যায়নি।'}
        </p>
        <Link to="/customers" className="text-sm font-semibold text-primary hover:underline">
          {isEn ? '← Back to Customers' : '← গ্রাহক তালিকায় ফিরুন'}
        </Link>
      </Card>
    );
  }

  const { customer: c, orders, addresses, reviews, duplicates } = data;
  const cleanPhone = (c.phone || '').replace(/[^\d]/g, '');
  const waPhone = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
  const openEdit = () => {
    setEditForm({
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      area: c.area || 'inside_dhaka',
      notes: c.notes || '',
      tags: c.tags || '',
      is_blacklisted: c.blacklisted || false,
    });
    setEditOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/customers"
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {isEn ? 'Customers' : 'গ্রাহক তালিকা'}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{c.name}</h1>
            {c.blacklisted && <Badge variant="danger">{isEn ? 'Blacklisted' : 'ব্ল্যাকলিস্টেড'}</Badge>}
            {c.deleted_at && <Badge variant="muted">{isEn ? 'Soft-Deleted' : 'মুছে ফেলা'}</Badge>}
          </div>
          <p className="font-mono text-sm text-muted-foreground">
            {c.phone}
            {c.email ? ` · ${c.email}` : ''}
          </p>
          {c.tags && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {c.tags
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean)
                .map((t) => (
                  <Badge key={t} variant="muted">
                    #{t}
                  </Badge>
                ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`tel:${cleanPhone}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
          >
            <Phone className="h-3.5 w-3.5" /> {isEn ? 'Call' : 'কল'}
          </a>
          <a
            href={`https://wa.me/${waPhone}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
          >
            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
          </a>
          <Link
            to={`/orders/new?customer_id=${encodeURIComponent(c.id)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> {isEn ? 'New Order' : 'নতুন অর্ডার'}
          </Link>
          <Button variant="outline" size="sm" onClick={openEdit}>
            <Edit className="h-3.5 w-3.5" /> {isEn ? 'Edit' : 'এডিট'}
          </Button>
          {isOwner && !c.deleted_at && (
            <Button variant="ghost" size="sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5 text-red-500" />
            </Button>
          )}
          {isOwner && c.deleted_at && (
            <Button variant="outline" size="sm" onClick={() => restoreMut.mutate()} disabled={restoreMut.isPending}>
              <RotateCcw className="h-3.5 w-3.5" /> {isEn ? 'Restore' : 'পুনরুদ্ধার'}
            </Button>
          )}
        </div>
      </div>

      {/* Duplicate Detection Banner */}
      {isOwner && duplicates.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold flex items-center gap-1.5">
              <GitMerge className="h-4 w-4 text-amber-600" />
              {isEn
                ? `${duplicates.length} possible duplicate(s) found by phone`
                : `একই ফোনে ${duplicates.length}টি ডুপ্লিকেট পাওয়া গেছে`}
            </p>
            <p className="text-xs text-muted-foreground">
              {duplicates.map((d) => `${d.name} (${d.phone})`).join(', ')}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => mergeMut.mutate(duplicates.map((d) => d.id))}
            disabled={mergeMut.isPending}
          >
            <GitMerge className="h-3.5 w-3.5" />
            {isEn ? 'Merge into this profile' : 'এই প্রোফাইলে মার্জ করুন'}
          </Button>
        </Card>
      )}

      {/* KPIs */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">
            {isEn ? 'Delivered Spent' : 'ডেলিভার্ড খরচ'}
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">
            {formatBdt(c.delivered_spent_bdt ?? c.total_spent_bdt ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">
            {isEn ? 'Active Orders' : 'সক্রিয় অর্ডার'}
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">
            {c.active_order_count ?? c.order_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Delivered' : 'ডেলিভার্ড'}</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-emerald-600">
            {c.delivered_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Returned' : 'রিটার্নড'}</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-amber-600">
            {c.returned_count ?? c.return_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Cancelled' : 'বাতিল'}</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-muted-foreground">
            {c.cancelled_count ?? 0}
          </p>
        </Card>
      </div>

      {/* Notes & Addresses */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5 space-y-2">
          <h2 className="text-sm font-bold">{isEn ? 'Internal Notes' : 'অভ্যন্তরীণ নোট'}</h2>
          <p className="text-sm text-muted-foreground whitespace-pre-wrap">
            {c.notes?.trim() || (isEn ? 'No notes yet. Click Edit to add notes.' : 'কোনো নোট নেই। এডিটে ক্লিক করে যোগ করুন।')}
          </p>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-primary" />
            {isEn ? `Delivery Addresses (${addresses.length})` : `ডেলিভারি ঠিকানা (${addresses.length})`}
          </h2>
          {addresses.length === 0 ? (
            <p className="text-sm text-muted-foreground">{isEn ? 'No addresses saved.' : 'কোনো ঠিকানা নেই।'}</p>
          ) : (
            <div className="space-y-2">
              {addresses.map((a, idx) => (
                <div key={idx} className="rounded-lg border border-border p-3 text-xs space-y-0.5">
                  <p className="font-medium text-foreground">{a.address}</p>
                  <p className="text-muted-foreground">
                    {areaLabel(a.area, isEn)}
                    {a.count > 0 ? ` · ${a.count} ${isEn ? 'order(s)' : 'টি অর্ডার'}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Order History */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <ShoppingBag className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold">
            {isEn ? `Order History (${orders.length})` : `অর্ডার ইতিহাস (${orders.length})`}
          </h2>
        </div>
        {orders.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            {isEn ? 'No orders yet.' : 'কোনো অর্ডার নেই।'}
          </p>
        ) : (
          <div className="divide-y divide-border">
            {orders.map((o) => (
              <Link
                key={o.id}
                to={`/orders/${o.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-muted/30 transition-colors"
              >
                <div>
                  <p className="font-mono text-xs font-bold">{o.order_number}</p>
                  <p className="text-xs text-muted-foreground">
                    {areaLabel(o.area, isEn)} · {formatDateTime(o.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={o.status} />
                  <span className="text-sm font-bold tabular-nums">{formatBdt(o.total)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>

      {/* WhatsApp Chat Panel */}
      <WhatsAppContextPanel mode="customer" id={c.id} />

      {/* Customer Reviews */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <Star className="h-4 w-4 text-amber-500" />
          <h2 className="text-sm font-bold">
            {isEn ? `Reviews (${reviews.length})` : `রিভিউ (${reviews.length})`}
          </h2>
        </div>
        {reviews.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            {isEn ? 'No reviews from this customer.' : 'এই গ্রাহকের কোনো রিভিউ নেই।'}
          </p>
        ) : (
          <div className="divide-y divide-border">
            {reviews.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{r.product_name}</span>
                    <Badge variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>
                      {r.status}
                    </Badge>
                    {r.verified_buyer && (
                      <Badge variant="muted">{isEn ? 'Verified' : 'ভেরিফায়েড'}</Badge>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">{formatDate(r.created_at)}</span>
                </div>
                <p className="text-xs text-amber-500">{'★'.repeat(r.rating)}{'☆'.repeat(Math.max(0, 5 - r.rating))}</p>
                <p className="text-sm">{r.comment}</p>
                {r.owner_reply && (
                  <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                    <strong>{isEn ? 'Reply:' : 'উত্তর:'}</strong> {r.owner_reply}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {r.status !== 'approved' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => reviewMut.mutate({ rid: r.id, patch: { status: 'approved' } })}
                    >
                      <Check className="h-3 w-3" /> {isEn ? 'Approve' : 'অনুমোদন'}
                    </Button>
                  )}
                  {r.status !== 'rejected' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => reviewMut.mutate({ rid: r.id, patch: { status: 'rejected' } })}
                    >
                      <X className="h-3 w-3" /> {isEn ? 'Reject' : 'প্রত্যাখ্যান'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setReplyTarget({ id: r.id, reply: r.owner_reply || '' })}
                  >
                    {isEn ? 'Reply' : 'উত্তর দিন'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteReviewMut.mutate(r.id)}
                  >
                    <Trash2 className="h-3 w-3 text-red-500" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Edit Customer Modal */}
      {editOpen && (
        <Modal
          open
          onClose={() => setEditOpen(false)}
          title={isEn ? 'Edit Customer' : 'গ্রাহক এডিট'}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              updateMut.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{isEn ? 'Name *' : 'নাম *'}</Label>
                <Input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isEn ? 'Phone *' : 'ফোন *'}</Label>
                <Input
                  required
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{isEn ? 'Email' : 'ইমেইল'}</Label>
                <Input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isEn ? 'Area' : 'এলাকা'}</Label>
                <select
                  value={editForm.area}
                  onChange={(e) => setEditForm({ ...editForm, area: e.target.value as DeliveryArea })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="inside_dhaka">{isEn ? 'Inside Dhaka' : 'ঢাকার ভিতরে'}</option>
                  <option value="dhaka_suburb">{isEn ? 'Dhaka Suburb' : 'ঢাকা উপশহর'}</option>
                  <option value="outside_dhaka">{isEn ? 'Outside Dhaka' : 'ঢাকার বাইরে'}</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>{isEn ? 'Address' : 'ঠিকানা'}</Label>
              <Input
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{isEn ? 'Tags (comma separated)' : 'ট্যাগ (কমা দিয়ে আলাদা)'}</Label>
              <Input
                placeholder="VIP, wholesale"
                value={editForm.tags}
                onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{isEn ? 'Notes' : 'নোট'}</Label>
              <Textarea
                rows={3}
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editForm.is_blacklisted}
                onChange={(e) => setEditForm({ ...editForm, is_blacklisted: e.target.checked })}
              />
              {isEn ? 'Blacklist this customer' : 'এই গ্রাহককে ব্ল্যাকলিস্ট করুন'}
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button type="submit" disabled={updateMut.isPending}>
                {updateMut.isPending
                  ? isEn
                    ? 'Saving...'
                    : 'সংরক্ষণ হচ্ছে...'
                  : isEn
                  ? 'Save Changes'
                  : 'সংরক্ষণ করুন'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Owner Delete Typed Confirm Modal */}
      {deleteOpen && (
        <Modal
          open
          onClose={() => {
            setDeleteOpen(false);
            setConfirmText('');
          }}
          title={isEn ? 'Delete Customer' : 'গ্রাহক মুছুন'}
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {orders.length > 0
                ? isEn
                  ? `This customer has ${orders.length} order(s). They will be soft-deleted and can be restored anytime.`
                  : `এই গ্রাহকের ${orders.length}টি অর্ডার আছে। এটি সফট-ডিলিট হবে এবং যেকোনো সময় পুনরুদ্ধার করা যাবে।`
                : isEn
                ? 'This customer has no orders and will be permanently deleted.'
                : 'এই গ্রাহকের কোনো অর্ডার নেই, তাই স্থায়ীভাবে মুছে ফেলা হবে।'}
            </p>
            <div className="space-y-1.5">
              <Label>
                {isEn ? 'Type DELETE to confirm' : 'নিশ্চিত করতে DELETE লিখুন'}
              </Label>
              <Input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDeleteOpen(false);
                  setConfirmText('');
                }}
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={confirmText.trim() !== 'DELETE' || deleteMut.isPending}
                onClick={() => deleteMut.mutate()}
              >
                {deleteMut.isPending
                  ? isEn
                    ? 'Deleting...'
                    : 'মুছে ফেলা হচ্ছে...'
                  : isEn
                  ? 'Confirm Delete'
                  : 'নিশ্চিত মুছুন'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Review Reply Modal */}
      {replyTarget && (
        <Modal
          open
          onClose={() => setReplyTarget(null)}
          title={isEn ? 'Reply to Review' : 'রিভিউতে উত্তর দিন'}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              reviewMut.mutate({
                rid: replyTarget.id,
                patch: { owner_reply: replyTarget.reply.trim() || null },
              });
            }}
          >
            <Textarea
              rows={3}
              value={replyTarget.reply}
              onChange={(e) => setReplyTarget({ ...replyTarget, reply: e.target.value })}
              placeholder={isEn ? 'Write owner reply...' : 'আপনার উত্তর লিখুন...'}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReplyTarget(null)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button type="submit" disabled={reviewMut.isPending}>
                {isEn ? 'Save Reply' : 'উত্তর সংরক্ষণ করুন'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
