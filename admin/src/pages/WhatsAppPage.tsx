import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BatteryCharging,
  FileText,
  KeyRound,
  ListChecks,
  Loader2,
  LogOut,
  MessageSquare,
  MoreVertical,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi, BASE_URL, USE_MOCKS } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Skeleton, Textarea } from '@/components/ui/primitives';
import { WhatsAppInbox } from '@/components/whatsapp/WhatsAppInbox';

type TabKey = 'connection' | 'inbox' | 'templates' | 'rules' | 'queue' | 'health';
const VALID_TABS: TabKey[] = ['inbox', 'connection', 'templates', 'rules', 'queue', 'health'];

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
  const token = useAuthStore((s) => s.token);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') as TabKey | null;
  const tab: TabKey = urlTab && VALID_TABS.includes(urlTab) ? urlTab : 'inbox';
  const [liveState, setLiveState] = useState<'connecting' | 'live' | 'reconnecting'>('connecting');
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(Boolean(searchParams.get('chat')));

  const setTab = (next: TabKey) => {
    setMenuOpen(false);
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    if (next !== 'inbox') params.delete('chat');
    setSearchParams(params, { replace: true });
  };

  useEffect(() => {
    if (!token || USE_MOCKS) return;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setLiveState(attempt === 0 ? 'connecting' : 'reconnecting');
      const url = `${BASE_URL}/admin/whatsapp/events?token=${encodeURIComponent(token)}`;
      es = new EventSource(url);
      es.onopen = () => {
        attempt = 0;
        setLiveState('live');
      };
      es.onmessage = (ev) => {
        if (!ev.data || ev.data === 'heartbeat') return;
        try {
          const parsed = JSON.parse(ev.data) as {
            type?: string;
            data?: { conversation_id?: string };
          };
          if (parsed.type === 'message' || parsed.type === 'conversation') {
            qc.invalidateQueries({ queryKey: ['wa-convs'] });
            qc.invalidateQueries({ queryKey: ['wa-summary'] });
            qc.invalidateQueries({ queryKey: ['wa-queue'] });
            if (parsed.data?.conversation_id) {
              qc.invalidateQueries({ queryKey: ['wa-msgs', parsed.data.conversation_id] });
            }
          } else if (parsed.type === 'status') {
            qc.invalidateQueries({ queryKey: ['wa-queue'] });
            qc.invalidateQueries({ queryKey: ['wa-msgs'] });
          } else if (parsed.type === 'presence') {
            qc.invalidateQueries({ queryKey: ['wa-session'] });
            qc.invalidateQueries({ queryKey: ['wa-summary'] });
          }
        } catch {
          // ignore malformed keep-alive frames
        }
      };
      es.onerror = () => {
        es?.close();
        if (cancelled) return;
        setLiveState('reconnecting');
        const delay = Math.min(15_000, 1500 * Math.pow(1.6, attempt++));
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [token, qc]);

  const tabs: Array<{ key: TabKey; en: string; bn: string; icon: typeof Wifi }> = [
    { key: 'inbox', en: 'Inbox', bn: 'ইনবক্স', icon: MessageSquare },
    { key: 'connection', en: 'Connection', bn: 'কানেকশন', icon: Wifi },
    { key: 'templates', en: 'Templates', bn: 'টেমপ্লেট', icon: FileText },
    { key: 'rules', en: 'Automation', bn: 'অটোমেশন', icon: Sliders },
    { key: 'queue', en: 'Queue / Log', bn: 'কিউ / লগ', icon: ListChecks },
    { key: 'health', en: 'Safety', bn: 'নিরাপত্তা', icon: ShieldCheck },
  ];

  const { data: summary } = useQuery({
    queryKey: ['wa-summary'],
    queryFn: adminApi.getWaSummary,
    refetchInterval: 30_000,
  });

  const activeTabMeta = tabs.find((t) => t.key === tab) || tabs[0];
  const hideChromeOnMobileThread = tab === 'inbox' && mobileThreadOpen;

  return (
    <div className="space-y-3">
      {/* Compact single-row header — hidden on phone when inside an open chat thread */}
      <div
        className={cn(
          'flex items-center justify-between gap-2 min-h-[44px]',
          hideChromeOnMobileThread && 'hidden lg:flex'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-5 w-5 shrink-0 text-[#0d4a36] dark:text-emerald-400" />
          <h1 className="text-lg sm:text-xl font-bold truncate">
            {isEn ? 'WhatsApp' : 'হোয়াটসঅ্যাপ'}
            <span className="lg:hidden text-xs font-medium text-muted-foreground ml-1.5">
              · {isEn ? activeTabMeta.en : activeTabMeta.bn}
            </span>
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
              liveState === 'live'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                liveState === 'live' ? 'bg-emerald-500 motion-safe:animate-pulse' : 'bg-amber-500'
              )}
            />
            {liveState === 'live' ? (isEn ? 'Live' : 'লাইভ') : isEn ? 'Sync' : 'সিঙ্ক'}
          </span>

          <button
            type="button"
            onClick={() => setTab('connection')}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors',
              summary?.status === 'connected'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
            )}
          >
            {summary?.status === 'connected'
              ? isEn
                ? 'Connected'
                : 'সংযুক্ত'
              : isEn
              ? 'Offline'
              : 'বিচ্ছিন্ন'}
          </button>

          {/* Phone overflow menu for all 6 sections (replaces tall 2-row wrapping tabs) */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={isEn ? 'WhatsApp sections' : 'হোয়াটসঅ্যাপ মেনু'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted transition-colors"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-border bg-card p-1.5 shadow-xl motion-safe:transition-all">
                  {tabs.map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTab(t.key)}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors',
                          tab === t.key
                            ? 'bg-[#0d4a36] text-[#faf7f0]'
                            : 'hover:bg-muted text-foreground'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="h-3.5 w-3.5" />
                          {isEn ? t.en : t.bn}
                        </span>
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
              </>
            )}
          </div>
        </div>
      </div>

      {/* Disconnected banner only on Connection tab (compact pill on Inbox) */}
      {tab !== 'inbox' && summary && summary.status !== 'connected' && (
        <Card className="border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground">
            <strong className="text-foreground">
              {isEn ? 'Not Connected — Messages Queued Safely. ' : 'সংযুক্ত নয় — মেসেজ কিউতে আছে। '}
            </strong>
            {isEn
              ? 'Scan the QR code or press Reconnect to restore your paired device.'
              : 'QR স্ক্যান করুন অথবা পুনরায় সংযোগ দিন।'}
          </p>
        </Card>
      )}

      {/* Desktop single-row non-wrapping tabs */}
      <div className="hidden lg:flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all duration-150',
                tab === t.key
                  ? 'border-[#0d4a36] bg-[#0d4a36] text-[#faf7f0] shadow-sm dark:border-emerald-600 dark:bg-emerald-700'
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

      {tab === 'inbox' ? (
        <div className="flex flex-1 min-h-0 flex-col">
          <WhatsAppInbox isEn={isEn} onMobileThreadChange={setMobileThreadOpen} />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto pb-4 space-y-3">
          {tab === 'connection' && (
            <ConnectionTab
              isEn={isEn}
              isOwner={isOwner}
              onRefresh={() => qc.invalidateQueries({ queryKey: ['wa-summary'] })}
            />
          )}
          {tab === 'templates' && <TemplatesTab isEn={isEn} />}
          {tab === 'rules' && <RulesTab isEn={isEn} />}
          {tab === 'queue' && <QueueTab isEn={isEn} />}
          {tab === 'health' && <HealthTab isEn={isEn} />}
        </div>
      )}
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
  const [showRepair, setShowRepair] = useState(false);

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
        ? 'WhatsApp is offline or starting.'
        : 'হোয়াটসঅ্যাপ অফলাইন বা চালু হচ্ছে।';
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
    onSuccess: (res) => {
      toast.success(
        res?.mode === 'tidb_restore'
          ? isEn
            ? 'Restoring saved session...'
            : 'সংরক্ষিত সেশন পুনরায় যুক্ত হচ্ছে...'
          : isEn
          ? 'Reconnect started'
          : 'পুনরায় সংযোগ শুরু হয়েছে',
        { id: 'wa-reconnect-ok' }
      );
      invalidate();
    },
    onError: showEngineError,
  });

  const syncMut = useMutation({
    mutationFn: adminApi.syncWaSession,
    onSuccess: (res) => {
      toast.success(
        res.phone_number
          ? isEn
            ? `Synced: ${res.display_name || res.phone_number}`
            : `সিঙ্ক সম্পন্ন: ${res.display_name || res.phone_number}`
          : isEn
          ? 'Identity checked — waiting for device info'
          : 'তথ্য যাচাই হয়েছে — ডিভাইস তথ্যের অপেক্ষায়',
        { id: 'wa-sync-ok' }
      );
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
      setShowRepair(false);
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
          ? 'Session security key rotated'
          : 'সেশন সিকিউরিটি কী পরিবর্তন হয়েছে',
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

  const isConnected = session?.status === 'connected';
  const showPairingCard = !isConnected || showRepair;
  const initials = (session?.display_name || 'KF')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'KF';

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5 space-y-4 border-[#ded6c5] dark:border-[#24342c]">
        {/* Connected Business Identity Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              {session?.profile_photo_url ? (
                <img
                  src={session.profile_photo_url}
                  alt={session.display_name || 'WhatsApp'}
                  className="h-12 w-12 rounded-full object-cover border border-border"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0d4a36] text-sm font-bold text-[#faf7f0]">
                  {initials}
                </div>
              )}
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-card',
                  isConnected ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold truncate">
                {session?.display_name || (isEn ? 'Khandani Business WhatsApp' : 'খানদানী বিজনেস হোয়াটসঅ্যাপ')}
              </h2>
              <p className="font-mono text-xs text-muted-foreground truncate">
                {session?.phone_number ? `+${session.phone_number.replace(/^\+/, '')}` : isEn ? 'Number syncing…' : 'নম্বর সিঙ্ক হচ্ছে…'}
              </p>
            </div>
          </div>
          <Badge variant={isConnected ? 'success' : 'warning'}>
            {isConnected ? (isEn ? 'Connected' : 'সংযুক্ত') : session?.status || 'disconnected'}
          </Badge>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[#faf6ee] dark:bg-[#192620] p-3 border border-[#eae2d3] dark:border-[#24342c]">
            <dt className="text-muted-foreground flex items-center gap-1">
              <Smartphone className="h-3 w-3" /> {isEn ? 'Device' : 'ডিভাইস'}
            </dt>
            <dd className="font-semibold mt-0.5">{session?.device_name || (isConnected ? 'Khandani Business Web' : '—')}</dd>
          </div>
          <div className="rounded-xl bg-[#faf6ee] dark:bg-[#192620] p-3 border border-[#eae2d3] dark:border-[#24342c]">
            <dt className="text-muted-foreground flex items-center gap-1">
              <BatteryCharging className="h-3 w-3" /> {isEn ? 'Battery' : 'ব্যাটারি'}
            </dt>
            <dd className="font-semibold mt-0.5 tabular-nums">
              {session?.battery_pct != null ? `${session.battery_pct}%` : '—'}
            </dd>
          </div>
          <div className="rounded-xl bg-[#faf6ee] dark:bg-[#192620] p-3 border border-[#eae2d3] dark:border-[#24342c]">
            <dt className="text-muted-foreground">{isEn ? 'Encrypted Backup' : 'এনক্রিপ্টেড ব্যাকআপ'}</dt>
            <dd className="font-semibold mt-0.5 text-emerald-700 dark:text-emerald-400">
              {session?.has_saved_state
                ? isEn
                  ? 'Active & Encrypted'
                  : 'সক্রিয় ও এনক্রিপ্টেড'
                : isEn
                ? 'None yet'
                : 'এখনো নেই'}
            </dd>
          </div>
          <div className="rounded-xl bg-[#faf6ee] dark:bg-[#192620] p-3 border border-[#eae2d3] dark:border-[#24342c]">
            <dt className="text-muted-foreground">{isEn ? 'Last Seen' : 'সর্বশেষ সংযোগ'}</dt>
            <dd className="font-semibold mt-0.5 tabular-nums">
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
          <Button size="sm" variant="outline" onClick={() => syncMut.mutate()} disabled={syncMut.isPending}>
            <RefreshCw className={cn('h-3.5 w-3.5', syncMut.isPending && 'animate-spin')} />
            {isEn ? 'Sync Profile' : 'প্রোফাইল সিঙ্ক'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => reconnectMut.mutate()} disabled={reconnectMut.isPending}>
            <Wifi className={cn('h-3.5 w-3.5', reconnectMut.isPending && 'animate-pulse')} />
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
                {isEn ? 'Rotate Key' : 'কী পরিবর্তন'}
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setLogoutOpen(true)}>
                <LogOut className="h-3.5 w-3.5" />
                {isEn ? 'Logout' : 'লগআউট'}
              </Button>
            </>
          )}
        </div>
      </Card>

      {!showPairingCard ? (
        <Card className="p-5 flex flex-col justify-between gap-4 border-emerald-500/30 bg-[#f6f1e7] dark:bg-[#13201a]">
          <div className="space-y-3">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0d4a36] text-[#faf7f0]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold">
              {isEn ? 'Device Connected & Protected' : 'ডিভাইস সংযুক্ত ও সুরক্ষিত'}
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {isEn
                ? 'Your WhatsApp business session is encrypted and persists automatically across server restarts. Order notifications, customer replies, and status updates are active.'
                : 'আপনার হোয়াটসঅ্যাপ বিজনেস সেশন এনক্রিপ্টেড অবস্থায় সংরক্ষিত আছে এবং সার্ভার রিস্টার্টের পরেও স্বয়ংক্রিয়ভাবে চালু থাকে। অর্ডার আপডেট ও ইনবক্স এখন সক্রিয়।'}
            </p>
          </div>
          {isOwner && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#e4ddce] dark:border-[#24342c]">
              <Button size="sm" variant="outline" onClick={() => setShowRepair(true)}>
                <QrCode className="h-3.5 w-3.5" />
                {isEn ? 'Pair Another Device' : 'অন্য ডিভাইস যুক্ত করুন'}
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold flex items-center gap-2">
              <QrCode className="h-5 w-5 text-[#0d4a36] dark:text-emerald-400" />
              {isEn ? 'Pair Device (QR or Phone Code)' : 'ডিভাইস যুক্ত করুন (QR / কোড)'}
            </h2>
            {isConnected && (
              <Button size="sm" variant="ghost" onClick={() => setShowRepair(false)}>
                {isEn ? 'Hide' : 'লুকান'}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => qrMut.mutate()} disabled={qrMut.isPending} className="bg-[#0d4a36] hover:bg-[#093829] text-[#faf7f0]">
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
      )}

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
                ? 'Logging out clears the encrypted session. Templates, logs, and queued messages stay safe. Type LOGOUT to confirm.'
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

function renderSamplePreview(body: string, isEn: boolean): string {
  const sample: Record<string, string> = {
    '{name}': isEn ? 'Rahim Ahmed' : 'রহিম আহমেদ',
    '{order_id}': 'KF-2027-DEMO1',
    '{items}': isEn ? 'Mustard Oil 1L × 1' : 'সরিষার তেল ১ লিটার × ১',
    '{total}': '385',
    '{delivery_charge}': '85',
    '{courier}': 'Steadfast',
    '{tracking}': 'SF-102938',
    '{eta}': isEn ? 'Tomorrow' : 'আগামীকাল',
    '{address}': isEn ? 'Dhanmondi 27, Dhaka' : 'ধানমন্ডি ২৭, ঢাকা',
    '{shop_phone}': '01896-315082',
  };
  let out = body;
  for (const [k, v] of Object.entries(sample)) {
    out = out.split(k).join(v);
  }
  return out;
}

function formatQueuePhone(raw: string, isEn: boolean): string {
  const d = (raw || '').replace(/\D/g, '');
  if (!d || d.length >= 14) return isEn ? 'Phone pending' : 'নম্বর যাচাই বাকি';
  if (d.startsWith('8801') && d.length === 13) return `+880 ${d.slice(3, 7)}-${d.slice(7)}`;
  return raw;
}

function TemplatesTab({ isEn }: { isEn: boolean }) {
  const qc = useQueryClient();
  const [selectedKey, setSelectedKey] = useState<string>('placed');
  const [previewLang, setPreviewLang] = useState<'bn' | 'en'>(isEn ? 'en' : 'bn');
  const [realPreview, setRealPreview] = useState<string>('');
  const [editBn, setEditBn] = useState<string | null>(null);
  const [editEn, setEditEn] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [delay, setDelay] = useState<number | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['wa-templates'],
    queryFn: adminApi.getWaTemplates,
  });

  const active = templates.find((t) => t.event_key === selectedKey) || templates[0];
  const curBn = editBn ?? active?.body_bn ?? '';
  const curEn = editEn ?? active?.body_en ?? '';
  const curEnabled = enabled ?? active?.enabled ?? true;
  const curDelay = delay ?? active?.delay_minutes ?? 0;

  const loadTemplate = (key: string) => {
    setSelectedKey(key);
    setEditBn(null);
    setEditEn(null);
    setEnabled(null);
    setDelay(null);
    setRealPreview('');
  };

  const saveMut = useMutation({
    mutationFn: () =>
      adminApi.updateWaTemplate(active!.event_key, {
        body_bn: curBn,
        body_en: curEn,
        enabled: curEnabled,
        delay_minutes: curDelay,
      }),
    onSuccess: () => {
      toast.success(isEn ? 'Template saved' : 'টেমপ্লেট সংরক্ষিত হয়েছে');
      setEditBn(null);
      setEditEn(null);
      setEnabled(null);
      setDelay(null);
      qc.invalidateQueries({ queryKey: ['wa-templates'] });
    },
  });

  const previewMut = useMutation({
    mutationFn: () => adminApi.previewWaTemplate(previewLang === 'bn' ? curBn : curEn),
    onSuccess: (res) => setRealPreview(res.rendered),
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-64 lg:col-span-3 rounded-2xl" />
        <Skeleton className="h-80 lg:col-span-5 rounded-2xl" />
        <Skeleton className="h-80 lg:col-span-4 rounded-2xl" />
      </div>
    );
  }

  const phonePreviewText =
    realPreview || renderSamplePreview(previewLang === 'bn' ? curBn : curEn, previewLang === 'en');

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Template List */}
      <Card className="lg:col-span-3 p-2 space-y-1 max-h-[560px] overflow-y-auto">
        {templates.map((t) => (
          <button
            key={t.event_key}
            type="button"
            onClick={() => loadTemplate(t.event_key)}
            className={cn(
              'w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition-colors',
              active?.event_key === t.event_key
                ? 'bg-[#0d4a36] text-[#faf7f0]'
                : 'hover:bg-muted'
            )}
          >
            <span className="font-semibold truncate">{isEn ? t.label_en : t.label_bn}</span>
            <Badge variant={t.enabled ? 'success' : 'muted'}>{t.enabled ? 'ON' : 'OFF'}</Badge>
          </button>
        ))}
      </Card>

      {/* Editor */}
      {active && (
        <Card className="lg:col-span-5 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm">{isEn ? active.label_en : active.label_bn}</h2>
              <p className="font-mono text-[10px] text-muted-foreground">{active.event_key}</p>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={curEnabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              {isEn ? 'Enabled' : 'সক্রিয়'}
            </label>
          </div>

          <div className="flex flex-wrap gap-1">
            {VAR_CHIPS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  if (previewLang === 'bn') setEditBn(`${curBn}${curBn.endsWith(' ') || curBn.endsWith('\n') ? '' : ' '}${v}`);
                  else setEditEn(`${curEn}${curEn.endsWith(' ') || curEn.endsWith('\n') ? '' : ' '}${v}`);
                }}
                className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] hover:bg-muted"
              >
                {v}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label>{isEn ? 'Bangla Template (Default)' : 'বাংলা টেমপ্লেট (ডিফল্ট)'}</Label>
            <Textarea
              rows={6}
              value={curBn}
              onFocus={() => setPreviewLang('bn')}
              onChange={(e) => {
                setEditBn(e.target.value);
                setRealPreview('');
              }}
              className="text-xs leading-relaxed"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{isEn ? 'English Template' : 'ইংরেজি টেমপ্লেট'}</Label>
            <Textarea
              rows={5}
              value={curEn}
              onFocus={() => setPreviewLang('en')}
              onChange={(e) => {
                setEditEn(e.target.value);
                setRealPreview('');
              }}
              className="text-xs leading-relaxed"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 text-xs">
              <Label>{isEn ? 'Delay (min):' : 'বিলম্ব (মিনিট):'}</Label>
              <Input
                type="number"
                min={0}
                max={1440}
                value={curDelay}
                onChange={(e) => setDelay(Number(e.target.value) || 0)}
                className="w-20 h-9"
              />
            </div>
            <Button
              size="sm"
              className="bg-[#0d4a36] hover:bg-[#093829] text-[#faf7f0]"
              onClick={() => saveMut.mutate()}
              disabled={saveMut.isPending}
            >
              {isEn ? 'Save Template' : 'সংরক্ষণ করুন'}
            </Button>
          </div>
        </Card>
      )}

      {/* Sticky WhatsApp Phone Preview */}
      {active && (
        <Card className="lg:col-span-4 p-4 space-y-3 bg-[#f6f1e7] dark:bg-[#101a16] border-[#ded6c5] dark:border-[#24342c] h-fit lg:sticky lg:top-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">{isEn ? 'Live Phone Preview' : 'ফোন প্রিভিউ'}</span>
            <div className="inline-flex rounded-md border border-border bg-card overflow-hidden text-[10px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setPreviewLang('bn');
                  setRealPreview('');
                }}
                className={cn('px-2.5 py-1', previewLang === 'bn' && 'bg-[#0d4a36] text-[#faf7f0]')}
              >
                BN
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewLang('en');
                  setRealPreview('');
                }}
                className={cn('px-2.5 py-1', previewLang === 'en' && 'bg-[#0d4a36] text-[#faf7f0]')}
              >
                EN
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0d4a36] text-[#faf7f0] p-3.5 text-[13px] leading-relaxed whitespace-pre-wrap shadow-sm">
            {phonePreviewText}
            <p className="mt-2 text-right text-[10px] opacity-70 tabular-nums">12:30 PM ✓✓</p>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="w-full bg-card"
            disabled={previewMut.isPending}
            onClick={() => previewMut.mutate()}
          >
            {previewMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {isEn ? 'Load Real Order Data' : 'আসল অর্ডার দিয়ে প্রিভিউ'}
          </Button>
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

  if (isLoading || !rules) {
    return (
      <Card className="p-5 space-y-4">
        <Skeleton className="h-6 w-56" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-20 w-full rounded-xl" />
      </Card>
    );
  }

  const val = <K extends keyof typeof rules>(k: K) =>
    k in form ? (form[k] as (typeof rules)[K]) : rules[k];
  const warmupOn = Boolean(val('warmup_mode'));
  const warmupDay = Math.max(1, Number(val('warmup_day')) || 1);
  const configuredDaily = Number(val('daily_cap')) || 250;
  const effectiveDaily = warmupOn
    ? Math.min(configuredDaily, warmupDay <= 2 ? 20 : warmupDay <= 5 ? 50 : warmupDay <= 10 ? 100 : configuredDaily)
    : configuredDaily;

  return (
    <Card className="p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold">
            {isEn ? 'Anti-Ban Pacing & Automation Rules' : 'অ্যান্টি-ব্যান পেসিং ও অটোমেশন রুলস'}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isEn
              ? `Effective daily limit today: ${effectiveDaily}/day${warmupOn ? ` (Warm-up Day ${warmupDay} ramp active; configured max ${configuredDaily})` : ''}`
              : `আজকের কার্যকর দৈনিক সীমা: ${effectiveDaily}/দিন${warmupOn ? ` (ওয়ার্ম-আপ দিন ${warmupDay}; সর্বোচ্চ সেট ${configuredDaily})` : ''}`}
          </p>
        </div>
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
          <Label>{isEn ? 'Daily Cap (Max)' : 'দৈনিক সীমা (সর্বোচ্চ)'}</Label>
          <Input type="number" value={configuredDaily} onChange={(e) => setForm({ ...form, daily_cap: Number(e.target.value) })} />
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
            checked={warmupOn}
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
            value={warmupDay}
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
        <Button
          className="bg-[#0d4a36] hover:bg-[#093829] text-[#faf7f0]"
          onClick={() => saveMut.mutate()}
          disabled={saveMut.isPending}
        >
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

  const { data: rules } = useQuery({
    queryKey: ['wa-rules'],
    queryFn: adminApi.getWaRules,
  });

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['wa-queue', status, search],
    queryFn: () => adminApi.getWaQueue({ status, search: search || undefined }),
    refetchInterval: 15_000,
    placeholderData: (prev) => prev,
  });

  const pauseMut = useMutation({
    mutationFn: (paused: boolean) => adminApi.updateWaRules({ automation_paused: paused }),
    onSuccess: (_res, paused) => {
      toast.success(
        paused
          ? isEn
            ? 'Automation queue paused'
            : 'অটোমেশন কিউ স্থগিত করা হয়েছে'
          : isEn
          ? 'Automation queue resumed'
          : 'অটোমেশন কিউ চালু করা হয়েছে'
      );
      qc.invalidateQueries({ queryKey: ['wa-rules'] });
      qc.invalidateQueries({ queryKey: ['wa-health'] });
    },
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

  const statusBadge = (r: (typeof rows)[number]) => {
    const label =
      r.direction === 'inbound' && r.status === 'delivered'
        ? isEn
          ? 'received'
          : 'গৃহীত'
        : r.status;
    return (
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
        {label}
      </Badge>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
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

        <Button
          size="sm"
          variant="outline"
          disabled={pauseMut.isPending}
          onClick={() => pauseMut.mutate(!rules?.automation_paused)}
        >
          {rules?.automation_paused
            ? isEn
              ? 'Resume Queue'
              : 'কিউ চালু করুন'
            : isEn
            ? 'Pause Queue'
            : 'কিউ স্থগিত করুন'}
        </Button>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="space-y-2.5 md:hidden">
        {isLoading ? (
          [1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)
        ) : rows.length === 0 ? (
          <Card className="p-8 text-center text-xs text-muted-foreground">
            {isEn ? 'No messages in queue/log.' : 'কিউ বা লগে কোনো মেসেজ নেই।'}
          </Card>
        ) : (
          rows.map((r) => (
            <Card key={r.id} className="p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono font-semibold">{formatQueuePhone(r.phone, isEn)}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {formatDateTime(r.created_at)}
                    {r.order_number ? ` · ${r.order_number}` : ''}
                    {r.direction === 'inbound' ? (isEn ? ' · In' : ' · আগত') : isEn ? ' · Out' : ' · প্রেরিত'}
                  </p>
                </div>
                {statusBadge(r)}
              </div>
              <p className="text-foreground/90 line-clamp-2">{r.body}</p>
              {r.error_reason && (
                <p className="text-[10px] text-red-600 dark:text-red-400">{r.error_reason}</p>
              )}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {isEn ? `Attempts: ${r.attempts}/${r.max_attempts}` : `চেষ্টা: ${r.attempts}/${r.max_attempts}`}
                </span>
                {(r.status === 'queued' || r.status === 'failed') && (
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => retryMut.mutate(r.id)}>
                    <RefreshCw className="h-3 w-3" /> {isEn ? 'Retry' : 'আবার চেষ্টা'}
                  </Button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Desktop Table (md+) */}
      <Card className="hidden md:block overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Time' : 'সময়'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Direction' : 'ধরন'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Phone / Order' : 'ফোন / অর্ডার'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Message' : 'মেসেজ'}</th>
              <th className="px-4 py-3 font-semibold">{isEn ? 'Status' : 'অবস্থা'}</th>
              <th className="px-4 py-3 font-semibold text-right">{isEn ? 'Action' : 'অ্যাকশন'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={6} className="p-6 text-center"><Skeleton className="h-8 w-full" /></td></tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  {isEn ? 'No messages in queue/log.' : 'কিউ বা লগে কোনো মেসেজ নেই।'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums">
                    {formatDateTime(r.created_at)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Badge variant="muted">
                      {r.direction === 'inbound' ? (isEn ? 'Inbound' : 'আগত') : isEn ? 'Outbound' : 'প্রেরিত'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold">{formatQueuePhone(r.phone, isEn)}</p>
                    {r.order_number && <p className="text-[10px] text-muted-foreground">{r.order_number}</p>}
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <p className="truncate">{r.body}</p>
                    {r.error_reason && (
                      <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">{r.error_reason}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-0.5 items-start">
                      {statusBadge(r)}
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {r.attempts}/{r.max_attempts}
                      </span>
                    </div>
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

  const { data: rules } = useQuery({
    queryKey: ['wa-rules'],
    queryFn: adminApi.getWaRules,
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

  if (isLoading || !h) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  const pct = h.effective_daily_cap > 0 ? Math.min(100, Math.round((h.sent_24h / h.effective_daily_cap) * 100)) : 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Ban-Risk Score' : 'ঝুঁকি স্কোর'}</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{h.risk_score}/100</p>
          <Badge variant={h.risk_level === 'green' ? 'success' : h.risk_level === 'yellow' ? 'warning' : 'danger'}>
            {h.risk_level.toUpperCase()}
          </Badge>
        </Card>
        <Card className="p-4 space-y-1.5">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Sent (24h)' : 'পাঠানো (২৪ ঘণ্টা)'}</p>
          <p className="text-2xl font-extrabold tabular-nums">
            {h.sent_24h}
            <span className="text-xs font-medium text-muted-foreground"> / {h.effective_daily_cap}</span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-[10px] text-muted-foreground">
            {rules?.warmup_mode
              ? isEn
                ? `Warm-up Day ${rules.warmup_day} cap (max ${rules.daily_cap})`
                : `ওয়ার্ম-আপ দিন ${rules.warmup_day} (সর্বোচ্চ ${rules.daily_cap})`
              : isEn
              ? `Daily cap: ${h.effective_daily_cap}/day`
              : `দৈনিক সীমা: ${h.effective_daily_cap}/দিন`}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Failed (24h)' : 'ব্যর্থ (২৪ ঘণ্টা)'}</p>
          <p className="mt-1 text-2xl font-extrabold text-red-600 tabular-nums">{h.failed_24h}</p>
          <p className="text-[10px] text-muted-foreground tabular-nums">{h.fail_rate_pct.toFixed(1)}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-muted-foreground">{isEn ? 'Opt-outs' : 'অপ্ট-আউট'}</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{h.opt_out_count}</p>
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
