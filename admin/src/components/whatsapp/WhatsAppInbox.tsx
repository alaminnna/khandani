import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  Send,
  Smile,
  Sparkles,
  Upload,
  User,
  X,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Skeleton } from '@/components/ui/primitives';

interface Conv {
  id: string;
  phone: string;
  customer_id: string | null;
  customer_name: string;
  latest_order_id: string | null;
  latest_order_number: string | null;
  assigned_staff: string | null;
  unread_count: number;
  opted_out: boolean;
  last_message_preview: string;
  last_message_at: string | null;
  bot_paused?: boolean;
  handoff_reason?: string | null;
}

interface WaMsg {
  id: string;
  phone: string;
  direction: 'inbound' | 'outbound';
  msg_type: string;
  body: string;
  media_url: string | null;
  order_id: string | null;
  order_number: string | null;
  event_key: string | null;
  status: string;
  error_reason: string | null;
  attempts: number;
  actor: string | null;
  created_at: string;
}

const EMOJIS = ['😊', '👍', '🙏', '✅', '📦', '🚚', '💛', '✨'];

const QUICK_REPLIES = [
  {
    en: 'Confirming',
    bn: 'কনফার্ম করছি',
    textBn: 'আসসালামু আলাইকুম! আপনার অর্ডারটি কনফার্ম করার জন্য যোগাযোগ করছি।',
    textEn: 'Assalamu Alaikum! Reaching out to confirm your Khandani Food order.',
  },
  {
    en: 'Shipped',
    bn: 'পাঠানো হয়েছে',
    textBn: 'আপনার অর্ডারটি কুরিয়ারে পাঠানো হয়েছে। ১–৩ কার্যদিবসের মধ্যে পেয়ে যাবেন।',
    textEn: 'Your order has been handed to the courier and will arrive in 1–3 business days.',
  },
  {
    en: 'Delivery Fee',
    bn: 'ডেলিভারি চার্জ',
    textBn: 'ডেলিভারি চার্জ: ঢাকার ভিতরে ১ কেজি ৳৮৫, উপশহর ৳১০৫, বাইরে ৳১২৫।',
    textEn: 'Delivery charge: Inside Dhaka 1kg ৳85, Suburb ৳105, Outside ৳125.',
  },
  {
    en: 'Thanks',
    bn: 'ধন্যবাদ',
    textBn: 'খানদানী ফুডের সাথে থাকার জন্য অসংখ্য ধন্যবাদ!',
    textEn: 'Thank you so much for choosing Khandani Food!',
  },
];

function isLikelyRawLid(raw: string): boolean {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return true;
  if (digits.startsWith('8801') && digits.length === 13) return false;
  if (digits.startsWith('01') && digits.length === 11) return false;
  if (digits.length >= 14) return true;
  return false;
}

function formatDisplayPhone(raw: string, isEn: boolean): { text: string; isLid: boolean } {
  if (isLikelyRawLid(raw)) {
    return {
      text: isEn ? 'Phone pending' : 'নম্বর যাচাই বাকি',
      isLid: true,
    };
  }
  const d = raw.replace(/\D/g, '');
  if (d.startsWith('8801') && d.length === 13) {
    return { text: `+880 ${d.slice(3, 7)}-${d.slice(7)}`, isLid: false };
  }
  return { text: raw, isLid: false };
}

function getInitials(name: string, fallback = 'KF'): string {
  const clean = (name || '').trim();
  if (!clean || /^\+?\d+$/.test(clean.replace(/[\s-]/g, ''))) return fallback;
  const parts = clean.split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || fallback;
}

function formatShortTime(iso: string | null, isEn: boolean): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(isEn ? 'en-US' : 'bn-BD', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateLabel(iso: string, isEn: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return isEn ? 'Today' : 'আজ';
  if (sameDay(d, yest)) return isEn ? 'Yesterday' : 'গতকাল';
  return d.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatCount(n: number, isEn: boolean): string {
  return n.toLocaleString(isEn ? 'en-US' : 'bn-BD');
}

export function WhatsAppInbox({
  isEn,
  onMobileThreadChange,
}: {
  isEn: boolean;
  onMobileThreadChange?: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const activeId = searchParams.get('chat');
  const setActiveId = (id: string | null) => {
    const params = new URLSearchParams(searchParams);
    if (id) params.set('chat', id);
    else params.delete('chat');
    params.set('tab', 'inbox');
    setSearchParams(params, { replace: true });
  };
  const [mobileView, setMobileView] = useState<'list' | 'thread'>(activeId ? 'thread' : 'list');
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    onMobileThreadChange?.(mobileView === 'thread');
  }, [mobileView, onMobileThreadChange]);

  // Per-thread isolated drafts so switching conversations never leaks text
  const [draftsByConv, setDraftsByConv] = useState<Record<string, string>>({});
  const draft = activeId ? draftsByConv[activeId] || '' : '';
  const setDraft = (val: string | ((prev: string) => string)) => {
    const key = activeId || '__none__';
    setDraftsByConv((prev) => {
      const cur = prev[key] || '';
      const next = typeof val === 'function' ? val(cur) : val;
      return { ...prev, [key]: next };
    });
  };
  const [msgType, setMsgType] = useState<'text' | 'image' | 'document' | 'location'>('text');
  const [mediaUrl, setMediaUrl] = useState('');
  const [showAttach, setShowAttach] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [tplLang, setTplLang] = useState<'bn' | 'en'>(isEn ? 'en' : 'bn');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(false);
  const [showJumpPill, setShowJumpPill] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const [mobileVp, setMobileVp] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    if (mobileView !== 'thread' || typeof window === 'undefined') {
      setMobileVp(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      if (window.innerWidth >= 1024) {
        setMobileVp(null);
        return;
      }
      setMobileVp({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.round(vv.height),
      });
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [mobileView]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxUrl(null);
        setLightboxZoom(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxUrl]);

  const uploadImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error(isEn ? 'Please select an image file' : 'অনুগ্রহ করে একটি ছবির ফাইল বাছাই করুন');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(isEn ? 'Image must be under 10 MB' : 'ছবি ১০ MB-এর মধ্যে হতে হবে');
      return;
    }
    setUploading(true);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          resolve(res.includes(',') ? res.split(',')[1] : res);
        };
        reader.onerror = () => reject(new Error('Read failed'));
        reader.readAsDataURL(file);
      });
      const uploaded = await adminApi.uploadMedia({
        filename: file.name || `wa-image-${Date.now()}.png`,
        content_base64: b64,
        size_bytes: file.size,
        mime_type: file.type || 'image/png',
        alt: file.name || 'WhatsApp image',
      });
      setMsgType('image');
      setMediaUrl(uploaded.url);
      setShowAttach(true);
      toast.success(isEn ? 'Image ready to send' : 'ছবি পাঠানোর জন্য প্রস্তুত');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : isEn ? 'Image upload failed' : 'ছবি আপলোড হয়নি');
    } finally {
      setUploading(false);
    }
  };

  const resolveMut = useMutation({
    mutationFn: (convId: string) => adminApi.resolveWaConversation(convId),
    onSuccess: () => {
      toast.success(
        isEn ? 'Resolved — bot resumed for this chat' : 'সমাধান হয়েছে — বট পুনরায় চালু'
      );
      qc.invalidateQueries({ queryKey: ['wa-convs'] });
      qc.invalidateQueries({ queryKey: ['wa-summary'] });
    },
  });

  const { data: rawConvs = [], isLoading: convsLoading } = useQuery({
    queryKey: ['wa-convs', filter],
    queryFn: () => adminApi.getWaConversations({ filter }),
    refetchInterval: 20_000,
    placeholderData: (prev) => prev,
  });

  const convs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rawConvs;
    const tokens = q.split(/\s+/).filter(Boolean);
    return rawConvs.filter((c) => {
      const hay = `${c.customer_name || ''} ${c.phone || ''} ${c.latest_order_number || ''} ${c.last_message_preview || ''}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [rawConvs, search]);

  const active: Conv | null = useMemo(
    () =>
      rawConvs.find((c) => c.id === activeId) ||
      convs.find((c) => c.id === activeId) ||
      (mobileView === 'list' ? convs[0] : null) ||
      null,
    [rawConvs, convs, activeId, mobileView]
  );

  const [olderMsgs, setOlderMsgs] = useState<WaMsg[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [newMsgCount, setNewMsgCount] = useState(0);
  const prevLatestLenRef = useRef(0);
  const isPrependingRef = useRef(false);

  const {
    data: latestPage,
    isLoading: msgsLoading,
    isError: msgsError,
    refetch: refetchMsgs,
  } = useQuery({
    queryKey: ['wa-msgs', active?.id],
    queryFn: () => adminApi.getWaMessagesPaged(active!.id, { limit: 30 }),
    enabled: Boolean(active?.id),
    refetchInterval: 10_000,
  });

  // Reset older pagination state cleanly when switching conversations
  useEffect(() => {
    setOlderMsgs([]);
    setHasMoreOlder(false);
    setNextBefore(null);
    setLoadingOlder(false);
    setNewMsgCount(0);
    prevLatestLenRef.current = 0;
  }, [active?.id]);

  // Sync hasMore/nextBefore from the initial latest page (only if user hasn't already loaded older pages)
  useEffect(() => {
    if (!latestPage) return;
    if (olderMsgs.length === 0) {
      setHasMoreOlder(Boolean(latestPage.has_more));
      setNextBefore(latestPage.next_before ?? null);
    }
  }, [latestPage, olderMsgs.length]);

  // Dedupe merged older + latest messages by id while preserving order
  const messages: WaMsg[] = useMemo(() => {
    const latest = latestPage?.items ?? [];
    if (olderMsgs.length === 0) return latest;
    const seen = new Set<string>();
    const out: WaMsg[] = [];
    for (const m of olderMsgs) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
    for (const m of latest) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
    return out;
  }, [olderMsgs, latestPage]);

  const loadOlderMessages = async () => {
    if (!active?.id || !hasMoreOlder || !nextBefore || loadingOlder) return;
    const el = canvasRef.current;
    const prevScrollHeight = el ? el.scrollHeight : 0;
    const prevScrollTop = el ? el.scrollTop : 0;
    setLoadingOlder(true);
    isPrependingRef.current = true;
    try {
      const page = await adminApi.getWaMessagesPaged(active.id, {
        limit: 30,
        before: nextBefore,
      });
      setOlderMsgs((prev) => {
        const seen = new Set<string>(page.items.map((x) => x.id));
        return [...page.items, ...prev.filter((x) => !seen.has(x.id))];
      });
      setHasMoreOlder(Boolean(page.has_more));
      setNextBefore(page.next_before ?? null);
      requestAnimationFrame(() => {
        const cur = canvasRef.current;
        if (cur) {
          cur.scrollTop = cur.scrollHeight - prevScrollHeight + prevScrollTop;
        }
        isPrependingRef.current = false;
      });
    } catch {
      isPrependingRef.current = false;
      toast.error(isEn ? 'Could not load older messages' : 'পুরোনো মেসেজ লোড করা যায়নি');
    } finally {
      setLoadingOlder(false);
    }
  };

  const { data: templates = [] } = useQuery({
    queryKey: ['wa-templates'],
    queryFn: adminApi.getWaTemplates,
    staleTime: 60_000,
  });

  const { data: orderDetail, isLoading: orderLoading } = useQuery({
    queryKey: ['wa-inbox-order', active?.latest_order_id],
    queryFn: () => adminApi.getOrder(active!.latest_order_id!),
    enabled: Boolean(active?.latest_order_id),
  });

  const { data: customerDetail } = useQuery({
    queryKey: ['wa-inbox-customer', active?.customer_id],
    queryFn: () => adminApi.getCustomer(active!.customer_id!),
    enabled: Boolean(active?.customer_id),
  });

  const scrollCanvasToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = canvasRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  // Snap to bottom when opening/switching threads
  useEffect(() => {
    if (messages.length === 0) return;
    const raf = requestAnimationFrame(() => {
      scrollCanvasToBottom('auto');
      setShowJumpPill(false);
      setNewMsgCount(0);
    });
    return () => cancelAnimationFrame(raf);
  }, [active?.id]);

  // Smart scroll on new latest messages: auto-scroll only if near bottom, else increment pill
  useEffect(() => {
    if (isPrependingRef.current) return;
    const latestLen = latestPage?.items?.length ?? 0;
    if (latestLen === 0) return;
    const prevLen = prevLatestLenRef.current;
    prevLatestLenRef.current = latestLen;
    if (prevLen === 0) {
      requestAnimationFrame(() => scrollCanvasToBottom('auto'));
      return;
    }
    if (latestLen > prevLen) {
      if (showJumpPill) {
        setNewMsgCount((c) => c + (latestLen - prevLen));
      } else {
        requestAnimationFrame(() => scrollCanvasToBottom('smooth'));
      }
    }
  }, [latestPage?.items?.length, showJumpPill]);

  const sendMut = useMutation({
    mutationFn: () =>
      adminApi.sendWaMessage({
        phone: active!.phone,
        body: draft.trim(),
        msg_type: msgType,
        media_url: msgType !== 'text' ? mediaUrl.trim() || undefined : undefined,
        order_id: active?.latest_order_id || undefined,
        order_number: active?.latest_order_number || undefined,
        customer_name: active?.customer_name || undefined,
      }),
    onSuccess: (res) => {
      setDraft('');
      setMediaUrl('');
      setMsgType('text');
      setShowAttach(false);
      setShowEmoji(false);
      if (res.status === 'sent') {
        toast.success(isEn ? 'Message sent' : 'মেসেজ পাঠানো হয়েছে');
      } else {
        toast.info(res.error_reason || (isEn ? 'Message queued safely' : 'মেসেজ কিউতে রাখা হয়েছে'));
      }
      qc.invalidateQueries({ queryKey: ['wa-msgs', active?.id] });
      qc.invalidateQueries({ queryKey: ['wa-convs'] });
      qc.invalidateQueries({ queryKey: ['wa-summary'] });
      qc.invalidateQueries({ queryKey: ['wa-queue'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : isEn ? 'Send failed' : 'পাঠানো যায়নি'),
  });

  const retryMut = useMutation({
    mutationFn: adminApi.retryWaMessage,
    onSuccess: (res) => {
      if (res.status === 'sent') toast.success(isEn ? 'Resent successfully' : 'পুনরায় পাঠানো হয়েছে');
      else toast.info(res.error_reason || (isEn ? 'Still queued' : 'এখনো কিউতে আছে'));
      qc.invalidateQueries({ queryKey: ['wa-msgs', active?.id] });
      qc.invalidateQueries({ queryKey: ['wa-queue'] });
    },
  });

  const applyTemplate = async (eventKey: string) => {
    const tpl = templates.find((t) => t.event_key === eventKey);
    if (!tpl) return;
    const raw = tplLang === 'en' ? tpl.body_en : tpl.body_bn;
    setPreviewLoading(true);
    try {
      const res = await adminApi.previewWaTemplate(raw, active?.latest_order_id || undefined);
      setDraft(res.rendered || raw);
      setShowTemplates(false);
    } catch {
      setDraft(
        raw
          .replace(/\{name\}/g, active?.customer_name || '')
          .replace(/\{order_id\}/g, active?.latest_order_number || '')
      );
      setShowTemplates(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openConversation = (c: Conv) => {
    setActiveId(c.id);
    setMobileView('thread');
    if (c.unread_count > 0) {
      adminApi.markWaRead(c.id).then(() => {
        qc.invalidateQueries({ queryKey: ['wa-convs'] });
        qc.invalidateQueries({ queryKey: ['wa-summary'] });
      });
    }
  };

  // Group messages by day with date separator labels
  const groupedItems = useMemo(() => {
    const items: Array<{ type: 'date'; label: string; key: string } | { type: 'msg'; msg: WaMsg }> = [];
    let lastDay = '';
    for (const m of messages) {
      const dayKey = (m.created_at || '').slice(0, 10);
      if (dayKey && dayKey !== lastDay) {
        lastDay = dayKey;
        items.push({ type: 'date', label: formatDateLabel(m.created_at, isEn), key: `d-${dayKey}` });
      }
      items.push({ type: 'msg', msg: m });
    }
    return items;
  }, [messages, isEn]);

  const activePhone = active ? formatDisplayPhone(active.phone, isEn) : null;
  const activeName =
    active && !isLikelyRawLid(active.customer_name || '') && active.customer_name?.trim()
      ? active.customer_name
      : activePhone && !activePhone.isLid
      ? activePhone.text
      : isEn
      ? 'Customer'
      : 'গ্রাহক';

  return (
    <Card
      style={
        mobileView === 'thread' && mobileVp
          ? { top: mobileVp.top, height: mobileVp.height, bottom: 'auto' }
          : undefined
      }
      className={cn(
        'flex flex-1 min-h-0 flex-col overflow-hidden border-[#ded6c5] dark:border-[#24342c] shadow-sm',
        mobileView === 'thread'
          ? 'fixed inset-0 z-[60] h-[100dvh] rounded-none border-0 lg:static lg:z-auto lg:h-full lg:rounded-2xl lg:border'
          : 'h-full'
      )}
    >
      <div className="grid h-full min-h-0 flex-1 grid-cols-1 lg:grid-cols-[310px_1fr] xl:grid-cols-[310px_1fr_300px]">
        {/* ================= LEFT PANE: CHAT LIST ================= */}
        <aside
          className={cn(
            'flex min-h-0 flex-col overflow-hidden border-b lg:border-b-0 lg:border-r border-[#e4ddce] dark:border-[#24342c] bg-[#fbf8f2] dark:bg-[#131e19]',
            mobileView === 'thread' && 'hidden lg:flex'
          )}
        >
          <div className="shrink-0 p-3 space-y-2.5 border-b border-[#e4ddce] dark:border-[#24342c]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isEn ? 'Search name, phone, order...' : 'নাম, ফোন বা অর্ডার খুঁজুন...'}
                className="pl-9 pr-8 bg-white dark:bg-[#192620] border-[#dfd7c8] dark:border-[#2b3d34]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                { k: 'all', l: isEn ? 'All' : 'সব' },
                { k: 'unread', l: isEn ? 'Unread' : 'অপঠিত' },
                { k: 'handoff', l: isEn ? 'Needs Admin' : 'অ্যাডমিন দরকার' },
                { k: 'ordered', l: isEn ? 'Orders' : 'অর্ডার' },
                { k: 'opted_out', l: isEn ? 'Opted Out' : 'অপ্ট-আউট' },
              ].map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => setFilter(f.k)}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                    filter === f.k
                      ? 'bg-[#0d4a36] text-[#faf7f0] dark:bg-[#1b6b50]'
                      : 'bg-white/80 dark:bg-[#1c2b24] text-muted-foreground border border-[#e2dacb] dark:border-[#2b3d34] hover:text-foreground'
                  )}
                >
                  {f.l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-[#ece5d7] dark:divide-[#1f2e27]">
            {convsLoading ? (
              <div className="p-3 space-y-2.5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : convs.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center space-y-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0d4a36]/10 text-[#0d4a36] dark:text-emerald-400">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <p className="text-xs font-semibold text-foreground">
                  {search
                    ? isEn
                      ? 'No matching chats found'
                      : 'কোনো মিল থাকা চ্যাট পাওয়া যায়নি'
                    : isEn
                    ? 'No conversations yet'
                    : 'এখনো কোনো চ্যাট নেই'}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {isEn
                    ? 'Incoming messages and order updates appear here automatically.'
                    : 'গ্রাহকের মেসেজ ও অর্ডার আপডেট এখানে স্বয়ংক্রিয়ভাবে দেখা যাবে।'}
                </p>
              </div>
            ) : (
              convs.map((c) => {
                const isActive = active?.id === c.id;
                const p = formatDisplayPhone(c.phone, isEn);
                const dispName =
                  !isLikelyRawLid(c.customer_name || '') && c.customer_name?.trim()
                    ? c.customer_name
                    : !p.isLid
                    ? p.text
                    : isEn
                    ? 'Customer'
                    : 'গ্রাহক';
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c)}
                    className={cn(
                      'w-full flex items-start gap-3 px-3.5 py-3 text-left transition-colors',
                      isActive
                        ? 'bg-[#0d4a36]/10 dark:bg-[#1b6b50]/25 border-l-3 border-l-[#0d4a36] dark:border-l-emerald-400'
                        : 'hover:bg-[#f2ece0] dark:hover:bg-[#1a2721]'
                    )}
                  >
                    <div className="relative shrink-0">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0d4a36] text-xs font-bold text-[#faf7f0]">
                        {getInitials(dispName)}
                      </div>
                      {!c.opted_out && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#fbf8f2] dark:border-[#131e19] bg-emerald-500" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold truncate text-foreground">{dispName}</p>
                        <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
                          {formatShortTime(c.last_message_at, isEn)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={cn('text-[10px] truncate', p.isLid ? 'italic text-amber-700 dark:text-amber-400' : 'font-mono text-muted-foreground')}>
                          {p.text}
                        </span>
                        {c.latest_order_number && (
                          <span className="inline-flex items-center rounded bg-[#0d4a36]/10 dark:bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-[#0d4a36] dark:text-emerald-300">
                            {c.latest_order_number}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-muted-foreground truncate">
                          {draftsByConv[c.id]?.trim() ? (
                            <>
                              <span className="font-bold text-amber-700 dark:text-amber-400">
                                {isEn ? 'Draft: ' : 'খসড়া: '}
                              </span>
                              {draftsByConv[c.id].trim()}
                            </>
                          ) : (
                            c.last_message_preview || (isEn ? 'No messages yet' : 'মেসেজ নেই')
                          )}
                        </p>
                        {c.unread_count > 0 && (
                          <span className="shrink-0 rounded-full bg-[#0d4a36] px-1.5 py-0.5 text-[10px] font-bold text-[#faf7f0] tabular-nums">
                            {formatCount(c.unread_count, isEn)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ================= CENTER PANE: THREAD ================= */}
        <section
          onTouchStart={(e) => {
            const x = e.touches[0]?.clientX ?? 999;
            touchStartXRef.current = x < 36 ? x : null;
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            touchStartXRef.current = null;
            if (startX === null) return;
            const endX = e.changedTouches[0]?.clientX ?? 0;
            if (endX - startX > 72) {
              setMobileView('list');
            }
          }}
          className={cn(
            'flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#f6f1e7] dark:bg-[#0f1814]',
            mobileView === 'list' && 'hidden lg:flex'
          )}
        >
          {!active ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0d4a36]/10 text-[#0d4a36] dark:text-emerald-400">
                <MessageSquare className="h-7 w-7" />
              </div>
              <p className="text-sm font-bold">
                {isEn ? 'Select a conversation' : 'একটি চ্যাট নির্বাচন করুন'}
              </p>
              <p className="text-xs text-muted-foreground max-w-xs">
                {isEn
                  ? 'Pick a customer from the left to read history, send templates, or view order details.'
                  : 'বাম পাশ থেকে একজন গ্রাহক বাছাই করে চ্যাট ইতিহাস, টেমপ্লেট ও অর্ডার তথ্য দেখুন।'}
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#e4ddce] dark:border-[#24342c] bg-[#fbf8f2] dark:bg-[#131e19] px-3 sm:px-4 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Back to chats"
                    className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-muted shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0d4a36] text-xs font-bold text-[#faf7f0]">
                    {getInitials(activeName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold truncate">{activeName}</p>
                      {active.opted_out && (
                        <Badge variant="warning">{isEn ? 'Opted Out' : 'অপ্ট-আউট'}</Badge>
                      )}
                    </div>
                    <p className={cn('text-[11px] truncate', activePhone?.isLid ? 'italic text-amber-700 dark:text-amber-400' : 'font-mono text-muted-foreground')}>
                      {activePhone?.text}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {active.latest_order_id && (
                    <Link
                      to={`/orders/${active.latest_order_id}`}
                      className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#0d4a36]/10 dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-[#0d4a36] dark:text-emerald-300 hover:opacity-80"
                    >
                      <Package className="h-3 w-3" />
                      {active.latest_order_number}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setInfoOpen((v) => !v)}
                    className="xl:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border hover:bg-muted"
                    title={isEn ? 'Customer & Order Info' : 'গ্রাহক ও অর্ডার তথ্য'}
                  >
                    <Info className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {active.bot_paused && (
                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span className="font-semibold text-amber-900 dark:text-amber-200 truncate">
                      {isEn
                        ? `Bot paused — Needs admin reply${active.handoff_reason ? ` (${active.handoff_reason.replace(/_/g, ' ')})` : ''}`
                        : `বট স্থগিত — অ্যাডমিনের উত্তর দরকার${active.handoff_reason ? ` (${active.handoff_reason.replace(/_/g, ' ')})` : ''}`}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] bg-white dark:bg-[#192620]"
                    disabled={resolveMut.isPending}
                    onClick={() => resolveMut.mutate(active.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {isEn ? 'Resolve & Resume Bot' : 'সমাধান ও বট চালু'}
                  </Button>
                </div>
              )}

              {/* Message Canvas */}
              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={canvasRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
                    const scrolledUp = dist > 140;
                    setShowJumpPill(scrolledUp);
                    if (!scrolledUp) setNewMsgCount(0);
                    if (el.scrollTop < 80 && hasMoreOlder && !loadingOlder && !msgsLoading) {
                      void loadOlderMessages();
                    }
                  }}
                  className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-2.5 overscroll-contain"
                >
                  {!msgsLoading && messages.length > 0 && (
                    <div className="flex justify-center pb-1">
                      {loadingOlder ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e9e1d2] dark:bg-[#1e2d26] px-3 py-1 text-[10px] font-semibold text-[#5a5343] dark:text-[#b7c4bc]">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {isEn ? 'Loading older messages…' : 'পুরোনো মেসেজ লোড হচ্ছে…'}
                        </span>
                      ) : hasMoreOlder ? (
                        <button
                          type="button"
                          onClick={() => void loadOlderMessages()}
                          className="rounded-full border border-[#d8cfbe] dark:border-[#2a3b33] bg-white/80 dark:bg-[#1a2721] px-3 py-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {isEn ? 'Load older messages' : 'আরো পুরোনো মেসেজ দেখুন'}
                        </button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground/75">
                          {isEn ? 'Beginning of conversation' : 'চ্যাটের শুরু'}
                        </span>
                      )}
                    </div>
                  )}
                {msgsLoading ? (
                  <div className="space-y-3 py-6">
                    <Skeleton className="h-12 w-2/3 rounded-2xl" />
                    <Skeleton className="h-12 w-1/2 ml-auto rounded-2xl" />
                    <Skeleton className="h-16 w-3/4 rounded-2xl" />
                  </div>
                ) : msgsError ? (
                  <div className="flex flex-col items-center justify-center py-10 space-y-2 text-center">
                    <AlertCircle className="h-6 w-6 text-red-500" />
                    <p className="text-xs font-semibold">
                      {isEn ? 'Could not load messages.' : 'মেসেজ লোড করা যায়নি।'}
                    </p>
                    <Button size="sm" variant="outline" onClick={() => refetchMsgs()}>
                      <RefreshCw className="h-3.5 w-3.5" /> {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
                    </Button>
                  </div>
                ) : groupedItems.length === 0 ? (
                  <p className="py-12 text-center text-xs text-muted-foreground">
                    {isEn ? 'Start the conversation below.' : 'নিচ থেকে মেসেজ পাঠানো শুরু করুন।'}
                  </p>
                ) : (
                  groupedItems.map((item) => {
                    if (item.type === 'date') {
                      return (
                        <div key={item.key} className="flex justify-center py-1.5">
                          <span className="rounded-full bg-[#e9e1d2] dark:bg-[#1e2d26] px-3 py-0.5 text-[10px] font-semibold text-[#5a5343] dark:text-[#b7c4bc]">
                            {item.label}
                          </span>
                        </div>
                      );
                    }
                    const m = item.msg;
                    const out = m.direction === 'outbound';
                    const isAuto = Boolean(m.event_key) || m.actor === 'auto-bot';
                    return (
                      <div key={m.id} className={cn('flex', out ? 'justify-end' : 'justify-start')}>
                        <div
                          className={cn(
                            'max-w-[78%] sm:max-w-[65%] rounded-2xl px-3 py-2 text-[13px] leading-[1.45] shadow-sm space-y-1 motion-safe:transition-transform',
                            out
                              ? 'bg-[#0d4a36] text-[#faf7f0] rounded-br-sm dark:bg-[#156147]'
                              : 'bg-white text-[#1f2924] border border-[#e6dfd1] rounded-bl-sm dark:bg-[#1b2822] dark:text-[#eef3ef] dark:border-[#2a3b33]'
                          )}
                        >
                          {out && (
                            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide opacity-75">
                              {isAuto ? (
                                <>
                                  <Bot className="h-2.5 w-2.5" />
                                  {isEn ? 'Automated' : 'অটো'}
                                </>
                              ) : (
                                <>
                                  <User className="h-2.5 w-2.5" />
                                  {isEn ? 'Manual' : 'ম্যানুয়াল'}
                                </>
                              )}
                            </div>
                          )}

                          {/* Rich media rendering without exposing raw URLs */}
                          {m.msg_type === 'image' && m.media_url && (
                            <button
                              type="button"
                              onClick={() => {
                                setLightboxUrl(m.media_url);
                                setLightboxZoom(false);
                              }}
                              className="group relative block overflow-hidden rounded-lg cursor-zoom-in"
                            >
                              <img
                                src={m.media_url}
                                alt={isEn ? 'Image attachment' : 'ছবি সংযুক্তি'}
                                className="max-h-56 w-full object-cover transition-transform group-hover:scale-[1.02]"
                              />
                              <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 p-1 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                <ZoomIn className="h-3.5 w-3.5" />
                              </span>
                            </button>
                          )}
                          {m.msg_type === 'document' && m.media_url && (
                            <a
                              href={m.media_url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-2 rounded-lg bg-black/10 px-2.5 py-2 text-[11px] font-semibold hover:underline"
                            >
                              <FileText className="h-4 w-4 shrink-0" />
                              {isEn ? 'Open document' : 'ডকুমেন্ট খুলুন'}
                            </a>
                          )}
                          {m.msg_type === 'location' && (
                            <div className="flex items-center gap-2 rounded-lg bg-black/10 px-2.5 py-2 text-[11px] font-semibold">
                              <MapPin className="h-4 w-4 shrink-0" />
                              {isEn ? 'Shared location' : 'শেয়ার করা লোকেশন'}
                            </div>
                          )}

                          <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>

                          {m.error_reason && (
                            <p className="text-[10px] rounded bg-red-500/20 px-2 py-1 text-red-100">
                              {m.error_reason}
                            </p>
                          )}

                          <div
                            className={cn(
                              'flex items-center justify-end gap-1.5 text-[10px] tabular-nums',
                              out ? 'text-[#faf7f0]/75' : 'text-muted-foreground'
                            )}
                          >
                            <span>{formatShortTime(m.created_at, isEn)}</span>
                            {out && m.status === 'queued' && (
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" /> {isEn ? 'queued' : 'কিউ'}
                              </span>
                            )}
                            {out && m.status === 'failed' && (
                              <button
                                type="button"
                                onClick={() => retryMut.mutate(m.id)}
                                className="inline-flex items-center gap-0.5 font-bold text-amber-200 hover:underline"
                              >
                                <AlertCircle className="h-3 w-3" /> {isEn ? 'Retry' : 'পুনরায়'}
                              </button>
                            )}
                            {out && m.status === 'sent' && (
                              <Check className="h-3.5 w-3.5 opacity-85" />
                            )}
                            {out && m.status === 'delivered' && (
                              <CheckCheck className="h-3.5 w-3.5 opacity-90" />
                            )}
                            {out && m.status === 'read' && (
                              <CheckCheck className="h-3.5 w-3.5 text-sky-300" />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={scrollEndRef} />
                </div>

                {showJumpPill && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewMsgCount(0);
                      scrollCanvasToBottom('smooth');
                    }}
                    aria-label={isEn ? 'Jump to latest' : 'সর্বশেষ মেসেজে যান'}
                    className="absolute bottom-3 right-4 z-10 inline-flex items-center gap-1 rounded-full bg-[#0d4a36] px-3 py-1.5 text-[11px] font-bold text-[#faf7f0] shadow-lg hover:bg-[#093829] active:scale-95 transition-transform"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    {newMsgCount > 0
                      ? isEn
                        ? `${newMsgCount} new`
                        : `${formatCount(newMsgCount, false)} নতুন`
                      : isEn
                      ? 'Latest'
                      : 'নিচে যান'}
                  </button>
                )}
              </div>

              {/* Sticky Composer */}
              <div className="shrink-0 border-t border-[#e4ddce] dark:border-[#24342c] bg-[#fbf8f2] dark:bg-[#131e19] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
                {/* Quick replies */}
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {QUICK_REPLIES.map((qr) => (
                    <button
                      key={qr.en}
                      type="button"
                      onClick={() => setDraft(isEn ? qr.textEn : qr.textBn)}
                      className="shrink-0 rounded-full border border-[#dfd7c8] dark:border-[#2b3d34] bg-white dark:bg-[#1b2822] px-2.5 py-1 text-[10px] font-semibold hover:bg-[#0d4a36]/10 transition-colors"
                    >
                      {isEn ? qr.en : qr.bn}
                    </button>
                  ))}
                </div>

                {/* Expandable Emoji Strip */}
                {showEmoji && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-[#e4ddce] dark:border-[#2b3d34] bg-white dark:bg-[#1a2721] px-2.5 py-1.5">
                    {EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setDraft((d) => d + em)}
                        className="text-base hover:scale-125 transition-transform px-1"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {/* Expandable Template Picker */}
                {showTemplates && templates.length > 0 && (
                  <div className="rounded-xl border border-[#e4ddce] dark:border-[#2b3d34] bg-white dark:bg-[#1a2721] p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-[#0d4a36] dark:text-emerald-400" />
                        {isEn ? 'Insert Order Template' : 'অর্ডার টেমপ্লেট বসান'}
                      </span>
                      <div className="inline-flex rounded-md border border-border overflow-hidden text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => setTplLang('bn')}
                          className={cn('px-2 py-0.5', tplLang === 'bn' && 'bg-[#0d4a36] text-white')}
                        >
                          BN
                        </button>
                        <button
                          type="button"
                          onClick={() => setTplLang('en')}
                          className={cn('px-2 py-0.5', tplLang === 'en' && 'bg-[#0d4a36] text-white')}
                        >
                          EN
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {templates.map((t) => (
                        <button
                          key={t.event_key}
                          type="button"
                          disabled={previewLoading}
                          onClick={() => void applyTemplate(t.event_key)}
                          className="rounded-lg border border-[#dfd7c8] dark:border-[#2b3d34] px-2.5 py-1 text-[11px] font-medium hover:bg-[#0d4a36]/10"
                        >
                          {tplLang === 'en' ? t.label_en : t.label_bn}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Hidden file input for direct image/camera upload */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadImageFile(f);
                    e.target.value = '';
                  }}
                />

                {/* Inline image preview before send */}
                {msgType === 'image' && mediaUrl && (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-white dark:bg-[#1a2721] p-2">
                    <img
                      src={mediaUrl}
                      alt={isEn ? 'Preview' : 'প্রিভিউ'}
                      className="h-14 w-14 rounded-lg object-cover border border-border shrink-0"
                    />
                    <div className="min-w-0 flex-1 text-[11px]">
                      <p className="font-bold text-foreground">
                        {isEn ? 'Photo ready to send' : 'ছবি পাঠানোর জন্য প্রস্তুত'}
                      </p>
                      <p className="text-muted-foreground truncate">
                        {isEn ? 'Add a caption below and press Send.' : 'নিচে ক্যাপশন লিখে পাঠান বাটনে ক্লিক করুন।'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMediaUrl('');
                        setMsgType('text');
                      }}
                      className="rounded-lg p-1.5 hover:bg-muted text-muted-foreground"
                      title={isEn ? 'Remove image' : 'ছবি সরান'}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Expandable Attachment Input */}
                {showAttach && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) void uploadImageFile(f);
                    }}
                    className={cn(
                      'flex flex-wrap items-center gap-2 rounded-xl border p-2 transition-colors',
                      isDragging
                        ? 'border-[#0d4a36] bg-[#0d4a36]/10 border-dashed'
                        : 'border-[#e4ddce] dark:border-[#2b3d34] bg-white dark:bg-[#1a2721]'
                    )}
                  >
                    <div className="inline-flex flex-wrap gap-1">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md bg-[#0d4a36] text-[#faf7f0] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#093829] disabled:opacity-60"
                      >
                        {uploading ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Upload className="h-3 w-3" />
                        )}
                        {uploading
                          ? isEn
                            ? 'Uploading…'
                            : 'আপলোড হচ্ছে…'
                          : isEn
                          ? 'Upload Photo'
                          : 'ছবি আপলোড'}
                      </button>
                      {(
                        [
                          { k: 'image', icon: ImageIcon, l: isEn ? 'Photo' : 'ছবি' },
                          { k: 'document', icon: FileText, l: isEn ? 'File' : 'ফাইল' },
                          { k: 'location', icon: MapPin, l: isEn ? 'Location' : 'লোকেশন' },
                        ] as const
                      ).map((opt) => {
                        const Ico = opt.icon;
                        return (
                          <button
                            key={opt.k}
                            type="button"
                            onClick={() => setMsgType(opt.k)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold',
                              msgType === opt.k ? 'bg-[#0d4a36]/15 text-[#0d4a36] dark:text-emerald-300' : 'hover:bg-muted'
                            )}
                          >
                            <Ico className="h-3 w-3" /> {opt.l}
                          </button>
                        );
                      })}
                    </div>
                    {msgType === 'location' && (
                      <Input
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder={isEn ? 'Address or map link' : 'ঠিকানা বা ম্যাপ লিংক'}
                        className="flex-1 min-w-[160px] h-8 text-xs"
                      />
                    )}
                    {msgType === 'document' && (
                      <Input
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder={isEn ? 'Document link (HTTPS)...' : 'ডকুমেন্ট লিংক (HTTPS)...'}
                        className="flex-1 min-w-[160px] h-8 text-xs"
                      />
                    )}
                  </div>
                )}

                {/* Main Input Row */}
                <form
                  className="flex items-end gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!draft.trim() && !mediaUrl) return;
                    sendMut.mutate();
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmoji((v) => !v);
                      setShowTemplates(false);
                      setShowAttach(false);
                    }}
                    className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-[#dfd7c8] dark:border-[#2b3d34] bg-white dark:bg-[#1b2822] hover:bg-muted"
                    title={isEn ? 'Emoji' : 'ইমোজি'}
                  >
                    <Smile className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTemplates((v) => !v);
                      setShowEmoji(false);
                      setShowAttach(false);
                    }}
                    className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-[#dfd7c8] dark:border-[#2b3d34] bg-white dark:bg-[#1b2822] hover:bg-muted"
                    title={isEn ? 'Templates' : 'টেমপ্লেট'}
                  >
                    <FileText className="h-4 w-4 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttach((v) => !v);
                      setShowEmoji(false);
                      setShowTemplates(false);
                    }}
                    className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-[#dfd7c8] dark:border-[#2b3d34] bg-white dark:bg-[#1b2822] hover:bg-muted"
                    title={isEn ? 'Attach Photo / File / Location' : 'ছবি / ফাইল / লোকেশন'}
                  >
                    <Paperclip className="h-4 w-4 text-muted-foreground" />
                  </button>

                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onPaste={(e) => {
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      for (const item of Array.from(items)) {
                        if (item.type.startsWith('image/')) {
                          const file = item.getAsFile();
                          if (file) {
                            e.preventDefault();
                            void uploadImageFile(file);
                          }
                          break;
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      const isDesktop =
                        typeof window !== 'undefined' &&
                        window.matchMedia('(pointer: fine)').matches;
                      if (e.key === 'Enter' && !e.shiftKey && isDesktop) {
                        e.preventDefault();
                        if (draft.trim() || mediaUrl) sendMut.mutate();
                      }
                    }}
                    placeholder={
                      msgType === 'image' && mediaUrl
                        ? isEn
                          ? 'Add a caption (optional)…'
                          : 'ছবির ক্যাপশন লিখুন (ঐচ্ছিক)…'
                        : isEn
                        ? 'Write a message or paste an image…'
                        : 'মেসেজ লিখুন বা ছবি পেস্ট করুন…'
                    }
                    className="flex-1 min-h-[38px] max-h-28 resize-none rounded-xl border border-[#dfd7c8] dark:border-[#2b3d34] bg-white dark:bg-[#1b2822] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0d4a36]/40"
                  />

                  <Button
                    type="submit"
                    size="sm"
                    disabled={sendMut.isPending || uploading || (!draft.trim() && !mediaUrl)}
                    className="h-9 shrink-0 rounded-xl bg-[#0d4a36] hover:bg-[#093829] text-[#faf7f0]"
                  >
                    {sendMut.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">{isEn ? 'Send' : 'পাঠান'}</span>
                  </Button>
                </form>
              </div>
            </>
          )}
        </section>

        {/* ================= RIGHT PANE: CUSTOMER & ORDER PANEL ================= */}
        <aside
          className={cn(
            'flex-col min-h-0 border-l border-[#e4ddce] dark:border-[#24342c] bg-[#fbf8f2] dark:bg-[#131e19] overflow-y-auto overscroll-contain',
            infoOpen ? 'flex border-t lg:border-t-0' : 'hidden xl:flex'
          )}
        >
          {!active ? (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-muted-foreground">
              {isEn ? 'No chat selected' : 'কোনো চ্যাট নির্বাচন করা হয়নি'}
            </div>
          ) : (
            <div className="p-4 space-y-4">
              {/* Customer Card */}
              <div className="text-center space-y-2 pb-4 border-b border-[#e4ddce] dark:border-[#24342c]">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#0d4a36] text-base font-bold text-[#faf7f0]">
                  {getInitials(activeName)}
                </div>
                <div>
                  <p className="text-sm font-bold">{activeName}</p>
                  <p className={cn('text-xs', activePhone?.isLid ? 'italic text-amber-700 dark:text-amber-400' : 'font-mono text-muted-foreground')}>
                    {activePhone?.text}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {!activePhone?.isLid && (
                    <a
                      href={`tel:${active.phone}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-white dark:bg-[#1b2822] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-muted"
                    >
                      <Phone className="h-3 w-3" /> {isEn ? 'Call' : 'কল'}
                    </a>
                  )}
                  {active.customer_id && (
                    <Link
                      to={`/customers/${active.customer_id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-white dark:bg-[#1b2822] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-muted"
                    >
                      <User className="h-3 w-3" /> {isEn ? 'Profile' : 'প্রোফাইল'}
                    </Link>
                  )}
                </div>
              </div>

              {/* Linked Order Summary */}
              {active.latest_order_id ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 text-[#0d4a36] dark:text-emerald-400" />
                      {isEn ? 'Latest Order' : 'সর্বশেষ অর্ডার'}
                    </h4>
                    <Link
                      to={`/orders/${active.latest_order_id}`}
                      className="text-[11px] font-semibold text-[#0d4a36] dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      {isEn ? 'Open' : 'খুলুন'} <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>

                  {orderLoading ? (
                    <Skeleton className="h-28 w-full rounded-xl" />
                  ) : orderDetail ? (
                    <div className="rounded-xl border border-[#e4ddce] dark:border-[#24342c] bg-white dark:bg-[#192620] p-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold">{orderDetail.order_number}</span>
                        <Badge variant="muted">{orderDetail.status}</Badge>
                      </div>

                      {Array.isArray(orderDetail.items) && orderDetail.items.length > 0 && (
                        <ul className="space-y-1 border-t border-border pt-2">
                          {orderDetail.items.map((it, idx) => (
                            <li key={idx} className="flex items-start justify-between gap-2 text-[11px]">
                              <span className="text-muted-foreground">
                                {it.product_name} {it.size ? `(${it.size})` : ''} × {it.qty}
                              </span>
                              <span className="font-semibold tabular-nums">
                                ৳{it.line_total_bdt}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="flex items-center justify-between border-t border-border pt-2 font-bold">
                        <span>{isEn ? 'Total' : 'মোট'}</span>
                        <span className="tabular-nums text-[#0d4a36] dark:text-emerald-400">
                          ৳{orderDetail.total}
                        </span>
                      </div>

                      {orderDetail.address && (
                        <p className="text-[11px] text-muted-foreground border-t border-border pt-2">
                          <span className="font-semibold text-foreground">{isEn ? 'Address:' : 'ঠিকানা:'}</span>{' '}
                          {orderDetail.address}
                        </p>
                      )}
                      {orderDetail.payment_method && (
                        <p className="text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{isEn ? 'Payment:' : 'পেমেন্ট:'}</span>{' '}
                          {orderDetail.payment_method.toUpperCase()}
                        </p>
                      )}
                      {orderDetail.tracking_code && (
                        <p className="text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{isEn ? 'Tracking:' : 'ট্র্যাকিং:'}</span>{' '}
                          <span className="font-mono">{orderDetail.tracking_code}</span>
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#dfd7c8] dark:border-[#2b3d34] p-4 text-center text-xs text-muted-foreground">
                  {isEn
                    ? 'No linked order yet for this contact.'
                    : 'এই গ্রাহকের কোনো অর্ডার এখনো যুক্ত হয়নি।'}
                </div>
              )}

              {/* Customer Lifetime Stats */}
              {customerDetail?.customer && (
                <div className="rounded-xl border border-[#e4ddce] dark:border-[#24342c] bg-white dark:bg-[#192620] p-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-[10px] text-muted-foreground">{isEn ? 'Orders' : 'মোট অর্ডার'}</p>
                    <p className="font-bold tabular-nums">{formatCount(customerDetail.customer.order_count || 0, isEn)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">{isEn ? 'Spent' : 'মোট খরচ'}</p>
                    <p className="font-bold tabular-nums">৳{formatCount(customerDetail.customer.delivered_spent_bdt || 0, isEn)}</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => {
            setLightboxUrl(null);
            setLightboxZoom(false);
          }}
        >
          <div
            className="relative max-h-[90vh] max-w-[92vw] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 self-end">
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => !z)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                <ZoomIn className="h-4 w-4" />
                {lightboxZoom ? (isEn ? 'Fit' : 'ফিট') : isEn ? 'Zoom' : 'জুম'}
              </button>
              <a
                href={lightboxUrl}
                download
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                <Download className="h-4 w-4" />
                {isEn ? 'Download' : 'ডাউনলোড'}
              </a>
              <button
                type="button"
                onClick={() => {
                  setLightboxUrl(null);
                  setLightboxZoom(false);
                }}
                aria-label="Close viewer"
                className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-auto max-h-[82vh] max-w-[90vw] rounded-xl">
              <img
                src={lightboxUrl}
                alt={isEn ? 'Full preview' : 'পূর্ণ ছবি'}
                onClick={() => setLightboxZoom((z) => !z)}
                className={cn(
                  'rounded-xl transition-transform cursor-zoom-in',
                  lightboxZoom ? 'scale-150 origin-center cursor-zoom-out' : 'max-h-[80vh] w-auto object-contain'
                )}
              />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
