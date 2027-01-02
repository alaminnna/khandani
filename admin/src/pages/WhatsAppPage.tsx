import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCheck,
  Clock,
  FileText,
  KeyRound,
  ListChecks,
  Loader2,
  LogOut,
  MessageSquare,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Skeleton, Textarea } from '@/components/ui/primitives';

type TabKey = 'connection' | 'inbox' | 'templates' | 'rules' | 'queue' | 'health';

const QUICK_REPLIES = [
  { label: 'Confirming', text: 'আসসালামু আলাইকুম! আপনার অর্ডারটি কনফার্ম করার জন্য কল করছি।' },
  { label: 'Shipped', text: 'আপনার অর্ডারটি কুরিয়ারে পাঠানো হয়েছে। ১–৩ দিনের মধ্যে পেয়ে যাবেন।' },
  { label: 'Delivery Fee', text: 'ডেলিভারি চার্জ: ঢাকার ভিতরে ১ কেজি ৳৮৫, উপশহর ৳১০৫, বাইরে ৳১২৫।' },
  { label: 'Thanks', text: 'খানদানী ফুডের সাথে থাকার জন্য অসংখ্য ধন্যবাদ!' },
];

const VAR_CHIPS = [
  '{name}',
  '{order_id}',
  '{items}',
  '{total}',
  '{delivery_charge}',
  '{courier}',
  '{tracking}',
  '{eta}',
  '{address}',
  '{shop_phone}',
];

export default function WhatsAppPage() {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const isOwner = useAuthStore((s) => s.user?.role === 'owner');
  const [tab, setTab] = useState<TabKey>('connection');

  const tabs: Array<{ key: TabKey; en: string; bn: string; icon: typeof Wifi }> = [
    { key: 'connection', en: 'Connection', bn: 'কানেকশন', icon: Wifi },
    { key: 'inbox', en: 'Inbox / Chats', bn: 'ইনবক্স / চ্যাট', icon: MessageSquare },
    { key: 'templates', en: 'Templates', bn: 'টেমপ্লেট', icon: FileText },
    { key: 'rules', en: 'Automation Rules', bn: 'অটোমেশন রুলস', icon: Sliders },
    { key: 'queue', en: 'Message Log / Queue', bn: 'মেসেজ কিউ / লগ', icon: ListChecks },
    { key: 'health', en: 'Safety / Health', bn: 'নিরাপত্তা ও স্বাস্থ্য', icon: ShieldCheck },
  ];

  const { data: summary } = useQuery({
    queryKey: ['wa-summary'],
    queryFn: adminApi.getWaSummary,
    refetchInterval: 30_000,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-emerald-600" />
            {isEn ? 'WhatsApp Operations' : 'হোয়াটসঅ্যাপ অপারেশনস'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Powered by oxidezap/whatsapp-rust bridge · Encrypted session · Anti-ban pacing'
              : 'oxidezap/whatsapp-rust ইঞ্জিন ব্রিজ · এনক্রিপ্টেড সেশন · অ্যান্টি-ব্যান সুরক্ষা'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={summary?.status === 'connected' ? 'success' : 'warning'}>
            {summary?.status === 'connected'
              ? isEn
                ? 'Connected'
                : 'সংযুক্ত'
              : isEn
              ? 'Disconnected'
              : 'বিচ্ছিন্ন'}
          </Badge>
          {summary && (
            <Badge
              variant={
                summary.risk_level === 'green'
                  ? 'success'
                  : summary.risk_level === 'yellow'
                  ? 'warning'
                  : 'danger'
              }
            >
              {isEn ? `Risk: ${summary.risk_level.toUpperCase()}` : `ঝুঁকি: ${summary.risk_level}`}
            </Badge>
          )}
        </div>
      </div>

      {/* Disconnected / Queue Protection Notice */}
      {summary && summary.status !== 'connected' && (
        <Card className="border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-foreground">
              {isEn
                ? 'WhatsApp Engine Not Connected — Messages Queued Safely'
                : 'হোয়াটসঅ্যাপ ইঞ্জিন সংযুক্ত নয় — মেসেজ নিরাপদে কিউতে আছে'}
            </p>
            <p className="text-muted-foreground">
              {isEn
                ? 'Secrets and session keys are auto-generated and encrypted in the database automatically (no manual setup required). Once the engine worker is live and paired via QR below, queued messages retry automatically — nothing is marked "sent" prematurely.'
                : 'সিক্রেট ও সেশন কী ডাটাবেজে স্বয়ংক্রিয়ভাবে এনক্রিপ্ট করে সংরক্ষিত হয় (কোনো ম্যানুয়াল সেটআপ লাগে না)। নিচে QR স্ক্যান করে যুক্ত করলে কিউতে থাকা মেসেজ স্বয়ংক্রিয়ভাবে পাঠানো হবে।'}
            </p>
          </div>
        </Card>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors',
                tab === t.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card hover:bg-muted'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {isEn ? t.en : t.bn}
              {t.key === 'inbox' && (summary?.unread ?? 0) > 0 && (
                <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] text-white">
                  {summary?.unread}
                </span>
              )}
              {t.key === 'queue' && (summary?.queued ?? 0) > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] text-white">
                  {summary?.queued}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'connection' && <ConnectionTab isEn={isEn} isOwner={isOwner} onRefresh={() => qc.invalidateQueries({ queryKey: ['wa-summary'] })} />}
      {tab === 'inbox' && <InboxTab isEn={isEn} />}
      {tab === 'templates' && <TemplatesTab isEn={isEn} />}
      {tab === 'rules' && <RulesTab isEn={isEn} />}
      {tab === 'queue' && <QueueTab isEn={isEn} />}
      {tab === 'health' && <HealthTab isEn={isEn} />}
    </div>
  );
}

function ConnectionTab({ isEn, isOwner, onRefresh }: { isEn: boolean; isOwner: boolean; onRefresh: () => void }) {
  const qc = useQueryClient();
  const [pairingPhone, setPairingPhone] = useState('');
  const [phoneErr, setPhoneErr] = useState('');
  const [engineErr, setEngineErr] = useState('');
  const [qrCountdown, setQrCountdown] = useState(0);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState('');

  const { data: session, isLoading } = useQuery({
    queryKey: ['wa-session'],
    queryFn: adminApi.getWaSession,
    refetchInterval: 10_000,
  });

  useEffect(() => {
    if (qrCountdown <= 0) return;
    const t = setTimeout(() => setQrCountdown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [qrCountdown]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['wa-session'] });
    onRefresh();
  };

  const showEngineError = (e: unknown) => {
    const msg =
      e instanceof Error
        ? e.message
        : isEn
        ? 'WhatsApp engine is offline or starting.'
        : 'হোয়াটসঅ্যাপ ইঞ্জিন অফলাইন বা চালু হচ্ছে।';
    setEngineErr(msg);
    toast.error(msg, { id: 'wa-engine-err' });
  };

  const qrMut = useMutation({
    mutationFn: adminApi.requestWaQr,
    onMutate: () => setEngineErr(''),
    onSuccess: () => {
      setQrCountdown(60);
      toast.success(isEn ? 'QR ready — scan within 60s' : 'QR প্রস্তুত — ৬০ সেকেন্ডের মধ্যে স্ক্যান করুন', {
        id: 'wa-qr-ok',
      });
      invalidate();
    },
    onError: showEngineError,
  });

  const pairMut = useMutation({
    mutationFn: () => adminApi.requestWaPairingCode(pairingPhone.replace(/[^\d+]/g, '')),
    onMutate: () => {
      setEngineErr('');
      setPhoneErr('');
    },
    onSuccess: () => {
      toast.success(isEn ? 'Pairing code generated' : 'পেয়ারিং কোড তৈরি হয়েছে', { id: 'wa-pair-ok' });
      invalidate();
    },
    onError: showEngineError,
  });

  const reconnectMut = useMutation({
    mutationFn: adminApi.reconnectWaSession,
    onMutate: () => setEngineErr(''),
    onSuccess: () => {
      toast.success(isEn ? 'Reconnect triggered' : 'পুনরায় সংযোগ শুরু হয়েছে', { id: 'wa-reconnect-ok' });
      invalidate();
    },
    onError: showEngineError,
  });

  const logoutMut = useMutation({
    mutationFn: adminApi.logoutWaSession,
    onSuccess: () => {
      toast.success(isEn ? 'WhatsApp session logged out' : 'হোয়াটসঅ্যাপ সেশন লগআউট হয়েছে', { id: 'wa-logout-ok' });
      setLogoutOpen(false);
      setConfirmLogout('');
      setQrCountdown(0);
      invalidate();
    },
    onError: showEngineError,
  });

  const rotateMut = useMutation({
    mutationFn: adminApi.rotateWaSecret,
    onSuccess: () => {
      toast.success(
        isEn
          ? 'Engine secret rotated in DB (no env changes needed)'
          : 'ইঞ্জিন সিক্রেট ডাটাবেজে রোটেশন হয়েছে',
        { id: 'wa-rotate-ok' }
      );
      invalidate();
    },
    onError: showEngineError,
  });

  const handleRequestPairing = () => {
    const cleaned = pairingPhone.replace(/[\s-]/g, '');
    if (!/^(\+?88)?01[3-9]\d{8}$/.test(cleaned)) {
      setPhoneErr(
        isEn
          ? 'Enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX)'
          : 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন 017XXXXXXXX)'
      );
      return;
    }
    setPhoneErr('');
    pairMut.mutate();
  };

  if (isLoading) return <Skeleton className="h-48 w-full rounded-2xl" />;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {session?.status === 'connected' ? (
              <Wifi className="h-5 w-5 text-emerald-600" />
            ) : (
              <WifiOff className="h-5 w-5 text-amber-500" />
            )}
            <h2 className="font-bold">{isEn ? 'Session Status' : 'সেশন অবস্থা'}</h2>
          </div>
          <Badge variant={session?.status === 'connected' ? 'success' : 'warning'}>
            {session?.status || 'disconnected'}
          </Badge>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg bg-muted/40 p-3">
            <dt className="text-muted-foreground">{isEn ? 'Number' : 'নম্বর'}</dt>
            <dd className="font-mono font-semibold mt-0.5">{session?.phone_number || '—'}</dd>
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            <dt className="text-muted-foreground">{isEn ? 'Name' : 'নাম'}</dt>
            <dd className="font-semibold mt-0.5">{session?.display_name || '—'}</dd>
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            <dt className="text-muted-foreground flex items-center gap-1">
              <Smartphone className="h-3 w-3" /> {isEn ? 'Device' : 'ডিভাইস'}
            </dt>
            <dd className="font-semibold mt-0.5">{session?.device_name || '—'}</dd>
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            <dt className="text-muted-foreground flex items-center gap-1">
              <BatteryCharging className="h-3 w-3" /> {isEn ? 'Battery' : 'ব্যাটারি'}
            </dt>
            <dd className="font-semibold mt-0.5">
              {session?.battery_pct != null ? `${session.battery_pct}%` : '—'}
            </dd>
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            <dt className="text-muted-foreground">{isEn ? 'Encrypted Backup' : 'এনক্রিপ্টেড ব্যাকআপ'}</dt>
            <dd className="font-semibold mt-0.5">
              {session?.has_saved_state
                ? isEn
                  ? 'Saved in DB'
                  : 'ডাটাবেজে সংরক্ষিত'
                : isEn
                ? 'None yet'
                : 'এখনো নেই'}
            </dd>
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            <dt className="text-muted-foreground">{isEn ? 'Last Seen' : 'সর্বশেষ সংযোগ'}</dt>
            <dd className="font-semibold mt-0.5">
              {session?.last_seen_at ? formatDateTime(session.last_seen_at) : '—'}
            </dd>
          </div>
        </dl>

        {session?.last_error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
            {session.last_error}
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-2">
          <Button size="sm" variant="outline" onClick={() => reconnectMut.mutate()} disabled={reconnectMut.isPending}>
            <RefreshCw className={cn('h-3.5 w-3.5', reconnectMut.isPending && 'animate-spin')} />
            {isEn ? 'Reconnect' : 'পুনরায় সংযোগ'}
          </Button>
          {isOwner && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => rotateMut.mutate()}
                disabled={rotateMut.isPending}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {isEn ? 'Rotate Secret' : 'সিক্রেট পরিবর্তন'}
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setLogoutOpen(true)}>
                <LogOut className="h-3.5 w-3.5" />
                {isEn ? 'Logout Session' : 'সেশন লগআউট'}
              </Button>
            </>
          )}
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="font-bold flex items-center gap-2">
          <QrCode className="h-5 w-5 text-primary" />
          {isEn ? 'Pair Device (QR or Phone Code)' : 'ডিভাইস যুক্ত করুন (QR / কোড)'}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => qrMut.mutate()} disabled={qrMut.isPending}>
            {qrMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <QrCode className="h-3.5 w-3.5" />}
            {qrCountdown > 0
              ? isEn
                ? `Refresh QR (${qrCountdown}s)`
                : `QR রিফ্রেশ (${qrCountdown}s)`
              : isEn
              ? 'Generate QR Code'
              : 'QR কোড তৈরি করুন'}
          </Button>
        </div>
        {engineErr && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            {engineErr}
          </p>
        )}
        {session?.qr_data && (
          <div className="rounded-xl border border-border bg-white p-4 text-center space-y-2">
            {session.qr_data.startsWith('data:image') ? (
              <img src={session.qr_data} alt="WhatsApp QR" className="mx-auto h-48 w-48" />
            ) : (
              <p className="font-mono text-[10px] break-all text-black">{session.qr_data}</p>
            )}
            {qrCountdown > 0 && (
              <p className="text-[11px] text-zinc-600 tabular-nums">
                {isEn ? `Expires in ${qrCountdown}s` : `${qrCountdown} সেকেন্ডে মেয়াদ শেষ`}
              </p>
            )}
          </div>
        )}
        <div className="border-t border-border pt-4 space-y-2">
          <Label>{isEn ? 'Pairing Code (alternative to QR)' : 'পেয়ারিং কোড (QR-এর বিকল্প)'}</Label>
          <div className="flex gap-2">
            <Input
              value={pairingPhone}
              onChange={(e) => {
                setPairingPhone(e.target.value);
                if (phoneErr) setPhoneErr('');
              }}
              placeholder="017XXXXXXXX"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!pairingPhone.trim() || pairMut.isPending}
              onClick={handleRequestPairing}
            >
              {pairMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              {isEn ? 'Get Code' : 'কোড নিন'}
            </Button>
          </div>
          {phoneErr && <p className="text-xs text-red-600 dark:text-red-400">{phoneErr}</p>}
          {session?.pairing_code && (
            <p className="rounded-lg bg-muted p-3 text-center font-mono text-lg font-extrabold tracking-widest">
              {session.pairing_code}
            </p>
          )}
        </div>
      </Card>

      {logoutOpen && (
        <Modal
          open
          onClose={() => {
            setLogoutOpen(false);
            setConfirmLogout('');
          }}
          title={isEn ? 'Confirm WhatsApp Logout' : 'হোয়াটসঅ্যাপ লগআউট নিশ্চিত করুন'}
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {isEn
                ? 'Logging out clears the encrypted session blob. Templates, logs, and queued messages stay safe. Type LOGOUT to confirm.'
                : 'লগআউট করলে এনক্রিপ্টেড সেশন মুছে যাবে। টেমপ্লেট, লগ ও কিউ নিরাপদ থাকবে। নিশ্চিত করতে LOGOUT লিখুন।'}
            </p>
            <Input
              value={confirmLogout}
              onChange={(e) => setConfirmLogout(e.target.value)}
              placeholder="LOGOUT"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setLogoutOpen(false)}>
                {isEn ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button
                variant="destructive"
                disabled={confirmLogout.trim() !== 'LOGOUT' || logoutMut.isPending}
                onClick={() => logoutMut.mutate()}
              >
                {isEn ? 'Logout' : 'লগআউট'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function InboxTab({ isEn }: { isEn: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [msgType, setMsgType] = useState<'text' | 'image' | 'document' | 'location'>('text');

  const { data: convs = [], isLoading } = useQuery({
    queryKey: ['wa-convs', search, filter],
    queryFn: () => adminApi.getWaConversations({ search: search || undefined, filter }),
    refetchInterval: 15_000,
  });
  const active = convs.find((c) => c.id === activeId) || convs[0] || null;

  const { data: messages = [] } = useQuery({
    queryKey: ['wa-msgs', active?.id],
    queryFn: () => adminApi.getWaMessages(active!.id),
    enabled: Boolean(active?.id),
    refetchInterval: 10_000,
  });

  const sendMut = useMutation({
    mutationFn: () =>
      adminApi.sendWaMessage({
        phone: active!.phone,
        body: draft.trim(),
        msg_type: msgType,
        media_url: mediaUrl.trim() || undefined,
        order_id: active?.latest_order_id || undefined,
        order_number: active?.latest_order_number || undefined,
        customer_name: active?.customer_name || undefined,
      }),
    onSuccess: (res) => {
      setDraft('');
      setMediaUrl('');
      setMsgType('text');
      if (res.status === 'sent') {
        toast.success(isEn ? 'Sent' : 'পাঠানো হয়েছে');
      } else {
        toast.info(res.error_reason || (isEn ? 'Queued' : 'কিউতে রাখা হয়েছে'));
      }
      qc.invalidateQueries({ queryKey: ['wa-msgs', active?.id] });
      qc.invalidateQueries({ queryKey: ['wa-convs'] });
      qc.invalidateQueries({ queryKey: ['wa-summary'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* Conversations list */}
      <Card className="p-3 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? 'Search phone, name, order...' : 'ফোন, নাম, অর্ডার খুঁজুন...'}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            { k: 'all', l: isEn ? 'All' : 'সব' },
            { k: 'unread', l: isEn ? 'Unread' : 'অপঠিত' },
            { k: 'ordered', l: isEn ? 'Order Linked' : 'অর্ডার যুক্ত' },
            { k: 'opted_out', l: isEn ? 'Opted Out' : 'অপ্ট-আউট' },
          ].map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setFilter(f.k)}
              className={cn(
                'rounded-md border px-2 py-1 text-[11px] font-semibold',
                filter === f.k ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
              )}
            >
              {f.l}
            </button>
          ))}
        </div>
        <div className="max-h-[420px] overflow-y-auto divide-y divide-border">
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : convs.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {isEn ? 'No conversations yet.' : 'এখনো কোনো চ্যাট নেই।'}
            </p>
          ) : (
            convs.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveId(c.id);
                  if (c.unread_count > 0) {
                    adminApi.markWaRead(c.id).then(() => {
                      qc.invalidateQueries({ queryKey: ['wa-convs'] });
                      qc.invalidateQueries({ queryKey: ['wa-summary'] });
                    });
                  }
                }}
                className={cn(
                  'w-full text-left px-3 py-2.5 hover:bg-muted/40 transition-colors',
                  active?.id === c.id && 'bg-muted/60'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold truncate">{c.customer_name || c.phone}</p>
                  {c.unread_count > 0 && (
                    <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] text-white">
                      {c.unread_count}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {c.phone}
                  {c.latest_order_number ? ` · ${c.latest_order_number}` : ''}
                </p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {c.last_message_preview}
                </p>
              </button>
            ))
          )}
        </div>
      </Card>

      {/* Thread */}
      <Card className="lg:col-span-2 flex flex-col overflow-hidden min-h-[480px]">
        {!active ? (
          <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground p-8">
            {isEn ? 'Select a conversation to view messages.' : 'মেসেজ দেখতে একটি চ্যাট নির্বাচন করুন।'}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <p className="text-sm font-bold flex items-center gap-2">
                  {active.customer_name || active.phone}
                  {active.opted_out && <Badge variant="warning">{isEn ? 'Opted Out' : 'অপ্ট-আউট'}</Badge>}
                </p>
                <p className="font-mono text-xs text-muted-foreground">{active.phone}</p>
              </div>
              {active.latest_order_id && (
                <Link
                  to={`/orders/${active.latest_order_id}`}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  {isEn ? `Order ${active.latest_order_number}` : `অর্ডার ${active.latest_order_number}`} →
                </Link>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-muted/20 max-h-[340px]">
              {messages.map((m) => {
                const out = m.direction === 'outbound';
                return (
                  <div key={m.id} className={cn('flex', out ? 'justify-end' : 'justify-start')}>
                    <div
                      className={cn(
                        'max-w-[82%] rounded-2xl px-3.5 py-2 text-xs space-y-1',
                        out ? 'bg-emerald-600 text-white' : 'bg-card border border-border'
                      )}
                    >
                      <p className="whitespace-pre-wrap">{m.body}</p>
                      {m.error_reason && (
                        <p className="text-[10px] opacity-80 italic">{m.error_reason}</p>
                      )}
                      <div className="flex items-center justify-end gap-1 text-[10px] opacity-75">
                        <span>{formatDateTime(m.created_at)}</span>
                        {out && m.status === 'queued' && <Clock className="h-3 w-3" />}
                        {out && (m.status === 'sent' || m.status === 'delivered' || m.status === 'read') && (
                          <CheckCheck className="h-3 w-3" />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-border p-3 space-y-2">
              <div className="flex flex-wrap gap-1">
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr.label}
                    type="button"
                    onClick={() => setDraft(qr.text)}
                    className="rounded-md border border-border px-2 py-0.5 text-[10px] font-medium hover:bg-muted"
                  >
                    {qr.label}
                  </button>
                ))}
              </div>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  sendMut.mutate();
                }}
              >
                <select
                  value={msgType}
                  onChange={(e) => setMsgType(e.target.value as typeof msgType)}
                  className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="text">Text</option>
                  <option value="image">Image</option>
                  <option value="document">Document</option>
                  <option value="location">Location</option>
                </select>
                {msgType !== 'text' && (
                  <Input
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="Media URL..."
                    className="w-40"
                  />
                )}
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={isEn ? 'Type reply...' : 'উত্তর লিখুন...'}
                  className="flex-1 min-w-[160px]"
                />
                <Button type="submit" size="sm" disabled={sendMut.isPending || !draft.trim()}>
                  <Send className="h-3.5 w-3.5" /> {isEn ? 'Send' : 'পাঠান'}
                </Button>
              </form>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function TemplatesTab({ isEn }: { isEn: boolean }) {
  const qc = useQueryClient();
  const [selectedKey, setSelectedKey] = useState<string>('placed');
  const [previewText, setPreviewText] = useState<string>('');
  const [editBn, setEditBn] = useState('');
  const [editEn, setEditEn] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState(0);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['wa-templates'],
    queryFn: adminApi.getWaTemplates,
  });

  const active = templates.find((t) => t.event_key === selectedKey) || templates[0];

  const loadTemplate = (t: (typeof templates)[number]) => {
    setSelectedKey(t.event_key);
    setEditBn(t.body_bn);
    setEditEn(t.body_en);
    setEnabled(t.enabled);
    setDelay(t.delay_minutes);
    setPreviewText('');
  };

  const saveMut = useMutation({
    mutationFn: () =>
      adminApi.updateWaTemplate(active!.event_key, {
        body_bn: editBn || active?.body_bn,
        body_en: editEn || active?.body_en,
        enabled,
        delay_minutes: delay,
      }),
    onSuccess: () => {
      toast.success(isEn ? 'Template saved' : 'টেমপ্লেট সংরক্ষিত হয়েছে');
      qc.invalidateQueries({ queryKey: ['wa-templates'] });
    },
  });

  const previewMut = useMutation({
    mutationFn: () => adminApi.previewWaTemplate(editBn || active?.body_bn || ''),
    onSuccess: (res) => setPreviewText(res.rendered),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-2 space-y-1 max-h-[520px] overflow-y-auto">
        {templates.map((t) => (
          <button
            key={t.event_key}
            type="button"
            onClick={() => loadTemplate(t)}
            className={cn(
              'w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors',
              active?.event_key === t.event_key ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
            )}
          >
            <span className="font-semibold">{isEn ? t.label_en : t.label_bn}</span>
            <Badge variant={t.enabled ? 'success' : 'muted'}>{t.enabled ? 'ON' : 'OFF'}</Badge>
          </button>
        ))}
      </Card>

      {active && (
        <Card className="lg:col-span-2 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">
              {isEn ? active.label_en : active.label_bn}{' '}
              <span className="font-mono text-xs text-muted-foreground">({active.event_key})</span>
            </h2>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={editBn ? enabled : active.enabled}
                onChange={(e) => {
                  if (!editBn) {
                    setEditBn(active.body_bn);
                    setEditEn(active.body_en);
                  }
                  setEnabled(e.target.checked);
                }}
              />
              {isEn ? 'Enabled' : 'সক্রিয়'}
            </label>
          </div>

          <div className="flex flex-wrap gap-1">
            {VAR_CHIPS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setEditBn((cur) => `${cur || active.body_bn} ${v}`)}
                className="rounded border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] hover:bg-muted"
              >
                {v}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label>{isEn ? 'Bangla Template (Default)' : 'বাংলা টেমপ্লেট (ডিফল্ট)'}</Label>
            <Textarea
              rows={4}
              value={editBn || active.body_bn}
              onChange={(e) => setEditBn(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{isEn ? 'English Template' : 'ইংরেজি টেমপ্লেট'}</Label>
            <Textarea
              rows={3}
              value={editEn || active.body_en}
              onChange={(e) => setEditEn(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs">
              <Label>{isEn ? 'Delay (min):' : 'বিলম্ব (মিনিট):'}</Label>
              <Input
                type="number"
                min={0}
                max={1440}
                value={editBn ? delay : active.delay_minutes}
                onChange={(e) => setDelay(Number(e.target.value) || 0)}
                className="w-20"
              />
            </div>
            <Button size="sm" variant="outline" onClick={() => previewMut.mutate()}>
              {isEn ? 'Preview with Real Order' : 'আসল অর্ডার দিয়ে প্রিভিউ'}
            </Button>
            <Button size="sm" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
              {isEn ? 'Save Template' : 'টেমপ্লেট সংরক্ষণ'}
            </Button>
          </div>
          {previewText && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs whitespace-pre-wrap">
              {previewText}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function RulesTab({ isEn }: { isEn: boolean }) {
  const qc = useQueryClient();
  const { data: rules, isLoading } = useQuery({
    queryKey: ['wa-rules'],
    queryFn: adminApi.getWaRules,
  });
  const [form, setForm] = useState<Record<string, unknown>>({});

  const saveMut = useMutation({
    mutationFn: () => adminApi.updateWaRules(form),
    onSuccess: () => {
      toast.success(isEn ? 'Automation rules saved' : 'অটোমেশন রুলস সংরক্ষিত হয়েছে');
      setForm({});
      qc.invalidateQueries({ queryKey: ['wa-rules'] });
      qc.invalidateQueries({ queryKey: ['wa-health'] });
    },
  });

  if (isLoading || !rules) return <Skeleton className="h-56 w-full" />;

  const val = <K extends keyof typeof rules>(k: K) => (k in form ? (form[k] as (typeof rules)[K]) : rules[k]);

  return (
    <Card className="p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">
          {isEn ? 'Anti-Ban Pacing & Automation Rules' : 'অ্যান্টি-ব্যান পেসিং ও অটোমেশন রুলস'}
        </h2>
        <label className="flex items-center gap-2 text-xs font-bold text-amber-600">
          <input
            type="checkbox"
            checked={Boolean(val('automation_paused'))}
            onChange={(e) => setForm({ ...form, automation_paused: e.target.checked })}
          />
          {isEn ? 'Pause All Automation' : 'সব অটোমেশন স্থগিত করুন'}
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label>{isEn ? 'Hourly Cap' : 'প্রতি ঘণ্টার সীমা'}</Label>
          <Input type="number" value={Number(val('hourly_cap'))} onChange={(e) => setForm({ ...form, hourly_cap: Number(e.target.value) })} />
        </div>
        <div className="space-y-1">
          <Label>{isEn ? 'Daily Cap' : 'দৈনিক সীমা'}</Label>
          <Input type="number" value={Number(val('daily_cap'))} onChange={(e) => setForm({ ...form, daily_cap: Number(e.target.value) })} />
        </div>
        <div className="space-y-1">
          <Label>{isEn ? 'Min Delay (sec)' : 'ন্যূনতম বিরতি (সেকেন্ড)'}</Label>
          <Input type="number" value={Number(val('min_delay_secs'))} onChange={(e) => setForm({ ...form, min_delay_secs: Number(e.target.value) })} />
        </div>
        <div className="space-y-1">
          <Label>{isEn ? 'Max Delay (sec)' : 'সর্বোচ্চ বিরতি (সেকেন্ড)'}</Label>
          <Input type="number" value={Number(val('max_delay_secs'))} onChange={(e) => setForm({ ...form, max_delay_secs: Number(e.target.value) })} />
        </div>
      </div>

      <div className="flex flex-wrap gap-6 text-xs font-semibold">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={Boolean(val('warmup_mode'))}
            onChange={(e) => setForm({ ...form, warmup_mode: e.target.checked })}
          />
          {isEn ? 'Warm-up Mode (gradual ramp for new numbers)' : 'ওয়ার্ম-আপ মোড (নতুন নম্বরের জন্য)'}
        </label>
        <div className="flex items-center gap-2">
          <Label>{isEn ? 'Warm-up Day:' : 'ওয়ার্ম-আপ দিন:'}</Label>
          <Input
            type="number"
            min={1}
            max={60}
            className="w-16"
            value={Number(val('warmup_day'))}
            onChange={(e) => setForm({ ...form, warmup_day: Number(e.target.value) })}
          />
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={Boolean(val('bot_enabled'))}
            onChange={(e) => setForm({ ...form, bot_enabled: e.target.checked })}
          />
          {isEn ? 'Auto-Reply Status Bot' : 'অটো-রিপ্লাই স্ট্যাটাস বট'}
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label>{isEn ? 'Away Message (BN)' : 'অফ-আওয়ার মেসেজ (বাংলা)'}</Label>
          <Textarea rows={2} value={String(val('away_message_bn'))} onChange={(e) => setForm({ ...form, away_message_bn: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label>{isEn ? 'Away Message (EN)' : 'অফ-আওয়ার মেসেজ (ইংরেজি)'}</Label>
          <Textarea rows={2} value={String(val('away_message_en'))} onChange={(e) => setForm({ ...form, away_message_en: e.target.value })} />
        </div>
      </div>

      <div className="flex justify-end">
        <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
          {isEn ? 'Save Rules' : 'রুলস সংরক্ষণ করুন'}
        </Button>
      </div>
    </Card>
  );
}

function QueueTab({ isEn }: { isEn: boolean }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['wa-queue', status, search],
    queryFn: () => adminApi.getWaQueue({ status, search: search || undefined }),
    refetchInterval: 15_000,
  });

  const retryMut = useMutation({
    mutationFn: adminApi.retryWaMessage,
    onSuccess: (res) => {
      if (res.status === 'sent') toast.success(isEn ? 'Message sent' : 'মেসেজ পাঠানো হয়েছে');
      else toast.info(res.error_reason || (isEn ? 'Still queued' : 'এখনো কিউতে আছে'));
      qc.invalidateQueries({ queryKey: ['wa-queue'] });
      qc.invalidateQueries({ queryKey: ['wa-summary'] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isEn ? 'Search phone, order #, text...' : 'ফোন, অর্ডার #, মেসেজ...'}
          className="max-w-xs"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-9 rounded-md border border-input bg-card px-2.5 text-xs"
        >
          <option value="all">{isEn ? 'All Status' : 'সব অবস্থা'}</option>
          <option value="queued">Queued</option>
          <option value="sent">Sent</option>
          <option value="delivered">Delivered</option>
          <option value="read">Read</option>
          <option value="failed">Failed</option>
          <option value="suppressed">Suppressed</option>
        </select>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Time' : 'সময়'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Phone / Order' : 'ফোন / অর্ডার'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Message' : 'মেসেজ'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Status' : 'অবস্থা'}</th>
              <th className="px-4 py-3 font-semibold text-right">{isEn ? 'Action' : 'অ্যাকশন'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={5} className="p-6 text-center"><Skeleton className="h-8 w-full" /></td></tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  {isEn ? 'No messages in queue/log.' : 'কিউ বা লগে কোনো মেসেজ নেই।'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {formatDateTime(r.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold">{r.phone}</p>
                    {r.order_number && <p className="text-[10px] text-muted-foreground">{r.order_number}</p>}
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <p className="truncate">{r.body}</p>
                    {r.error_reason && (
                      <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">{r.error_reason}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        r.status === 'failed'
                          ? 'danger'
                          : r.status === 'queued'
                          ? 'warning'
                          : r.status === 'suppressed'
                          ? 'muted'
                          : 'success'
                      }
                    >
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {(r.status === 'queued' || r.status === 'failed') && (
                      <Button size="sm" variant="outline" onClick={() => retryMut.mutate(r.id)}>
                        <RefreshCw className="h-3 w-3" /> {isEn ? 'Retry' : 'আবার চেষ্টা'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function HealthTab({ isEn }: { isEn: boolean }) {
  const qc = useQueryClient();
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');

  const { data: h, isLoading } = useQuery({
    queryKey: ['wa-health'],
    queryFn: adminApi.getWaHealth,
  });

  const addMut = useMutation({
    mutationFn: () => adminApi.addWaSuppression(phone, 'manual', note),
    onSuccess: () => {
      toast.success(isEn ? 'Number added to suppression list' : 'নম্বর সাপ্রেশন তালিকায় যোগ হয়েছে');
      setPhone('');
      setNote('');
      qc.invalidateQueries({ queryKey: ['wa-health'] });
    },
  });

  const rmMut = useMutation({
    mutationFn: adminApi.removeWaSuppression,
    onSuccess: () => {
      toast.success(isEn ? 'Removed from suppression list' : 'তালিকা থেকে সরানো হয়েছে');
      qc.invalidateQueries({ queryKey: ['wa-health'] });
    },
  });

  if (isLoading || !h) return <Skeleton className="h-56 w-full" />;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Ban-Risk Score' : 'ঝুঁকি স্কোর'}</p>
          <p className="mt-1 text-2xl font-extrabold">{h.risk_score}/100</p>
          <Badge variant={h.risk_level === 'green' ? 'success' : h.risk_level === 'yellow' ? 'warning' : 'danger'}>
            {h.risk_level.toUpperCase()}
          </Badge>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Sent (24h)' : 'পাঠানো (২৪ ঘণ্টা)'}</p>
          <p className="mt-1 text-2xl font-extrabold">{h.sent_24h}</p>
          <p className="text-[10px] text-muted-foreground">
            {isEn ? `Cap: ${h.effective_daily_cap}/day` : `সীমা: ${h.effective_daily_cap}/দিন`}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Failed (24h)' : 'ব্যর্থ (২৪ ঘণ্টা)'}</p>
          <p className="mt-1 text-2xl font-extrabold text-red-600">{h.failed_24h}</p>
          <p className="text-[10px] text-muted-foreground">{h.fail_rate_pct.toFixed(1)}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Opt-outs' : 'অপ্ট-আউট'}</p>
          <p className="mt-1 text-2xl font-extrabold">{h.opt_out_count}</p>
          <p className="text-[10px] text-muted-foreground">STOP / বন্ধ</p>
        </Card>
      </div>

      <Card className="p-5 space-y-2">
        <h3 className="text-sm font-bold">{isEn ? 'Health Factors' : 'স্বাস্থ্য মূল্যায়ন'}</h3>
        <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
          {h.risk_reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </Card>

      <Card className="p-5 space-y-3">
        <h3 className="text-sm font-bold">
          {isEn ? 'Opt-Out & Suppression List' : 'অপ্ট-আউট ও ব্লক তালিকা'}
        </h3>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!phone.trim()) return;
            addMut.mutate();
          }}
        >
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="017XXXXXXXX" className="w-44" />
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={isEn ? 'Reason note' : 'কারণ'} className="flex-1 min-w-[160px]" />
          <Button type="submit" size="sm" disabled={!phone.trim() || addMut.isPending}>
            {isEn ? 'Suppress Number' : 'ব্লক করুন'}
          </Button>
        </form>
        <div className="divide-y divide-border text-xs">
          {h.suppressions.length === 0 ? (
            <p className="py-4 text-center text-muted-foreground">
              {isEn ? 'No suppressed numbers.' : 'কোনো ব্লক নম্বর নেই।'}
            </p>
          ) : (
            h.suppressions.map((s) => (
              <div key={s.phone} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="font-mono font-semibold">{s.phone}</span>{' '}
                  <Badge variant="muted">{s.reason}</Badge>
                  {s.note && <span className="ml-2 text-muted-foreground">{s.note}</span>}
                </div>
                <Button size="sm" variant="ghost" onClick={() => rmMut.mutate(s.phone)}>
                  <Trash2 className="h-3.5 w-3.5 text-red-500" />
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
