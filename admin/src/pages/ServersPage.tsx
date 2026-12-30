import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  RefreshCw,
  Server,
} from 'lucide-react';
import { toast } from 'sonner';
import { BASE_URL } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label } from '@/components/ui/primitives';

interface NodeState {
  url: string;
  ok: boolean | null;
  rttMs: number;
  dbMs: number | null;
  instanceId: string;
  version: string;
  fails: number;
  lastChecked: string;
}

const SERVERS_KEY = 'kf_admin_api_servers_v1';
const PROD_PRIMARY_SERVER = BASE_URL.replace(/\/api\/v1\/?$/, '') || 'https://khandani.onrender.com';
const DEFAULT_SERVERS = [PROD_PRIMARY_SERVER];

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url.trim());
}

function loadUrls(): string[] {
  try {
    const raw = localStorage.getItem(SERVERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as string[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleaned = import.meta.env.DEV
          ? parsed
          : parsed.filter((u) => typeof u === 'string' && !isLocalUrl(u));
        if (cleaned.length > 0) return cleaned.slice(0, 4);
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_SERVERS;
}

export default function ServersPage() {
  const isEn = useIsEn();
  const [urlsText, setUrlsText] = useState(() => loadUrls().join('\n'));
  const [nodes, setNodes] = useState<NodeState[]>(() =>
    loadUrls().map((url) => ({
      url,
      ok: null,
      rttMs: 0,
      dbMs: null,
      instanceId: '—',
      version: '—',
      fails: 0,
      lastChecked: '—',
    }))
  );
  const [autoPing, setAutoPing] = useState(false);
  const [pinging, setPinging] = useState(false);

  const parseUrls = useCallback((): string[] => {
    return urlsText
      .split('\n')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
      .slice(0, 4);
  }, [urlsText]);

  const pingAll = useCallback(async () => {
    const list = parseUrls();
    if (list.length === 0) return;
    setPinging(true);
    try {
      const results = await Promise.all(
        list.map(async (url) => {
          const t0 = performance.now();
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 3500);
          try {
            const res = await fetch(`${url}/health`, {
              cache: 'no-store',
              signal: ctrl.signal,
            });
            const rttMs = Math.round(performance.now() - t0);
            if (!res.ok) {
              return { url, ok: false, rttMs, dbMs: null, instanceId: '—', version: '—' };
            }
            const data = (await res.json()) as {
              instance_id?: string;
              version?: string;
              db_latency_ms?: number | null;
            };
            return {
              url,
              ok: true,
              rttMs,
              dbMs: data.db_latency_ms ?? null,
              instanceId: data.instance_id || 'api',
              version: data.version || '—',
            };
          } catch {
            return { url, ok: false, rttMs: 0, dbMs: null, instanceId: '—', version: '—' };
          } finally {
            clearTimeout(timer);
          }
        })
      );

      const nowStr = new Date().toLocaleTimeString();
      setNodes((prev) =>
        results.map((r) => {
          const old = prev.find((p) => p.url === r.url);
          const fails = r.ok ? 0 : (old?.fails ?? 0) + 1;
          return { ...r, fails, lastChecked: nowStr };
        })
      );
    } finally {
      setPinging(false);
    }
  }, [parseUrls]);

  useEffect(() => {
    void pingAll();
    // Run initial live health check once on mount (do not re-ping on every keystroke in textarea)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoPing) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void pingAll();
    }, 60_000);
    return () => clearInterval(id);
  }, [autoPing, pingAll]);

  const handleSaveList = () => {
    const list = parseUrls();
    if (list.length === 0) {
      toast.error(isEn ? 'Add at least 1 server URL' : 'কমপক্ষে ১টি সার্ভার URL দিন');
      return;
    }
    localStorage.setItem(SERVERS_KEY, JSON.stringify(list));
    setNodes(
      list.map((url) => ({
        url,
        ok: null,
        rttMs: 0,
        dbMs: null,
        instanceId: '—',
        version: '—',
        fails: 0,
        lastChecked: '—',
      }))
    );
    toast.success(
      isEn
        ? `Saved ${list.length} backend URL(s)`
        : `${list.length}টি সার্ভার URL সংরক্ষিত হয়েছে`
    );
  };

  const envSnippet = `NEXT_PUBLIC_API_SERVERS=${parseUrls().join(',')}\nNEXT_PUBLIC_SITE_ID=khandani-food-bd`;

  const copyEnv = async () => {
    try {
      await navigator.clipboard.writeText(envSnippet);
      toast.success(isEn ? 'Frontend env copied!' : 'ফ্রন্টএন্ড env কপি হয়েছে!');
    } catch {
      toast.error(isEn ? 'Copy failed' : 'কপি করা যায়নি');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Server className="h-5 w-5 text-[#A36F0D] dark:text-[#E3B341]" />
            {isEn ? 'Server Monitoring (1–4 Nodes)' : 'সার্ভার মনিটরিং (১–৪ নোড)'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Default: 1 primary Render free-tier instance (750 hrs/mo safe). Scale up to 4 URLs anytime without code changes.'
              : 'ডিফল্ট: ১টি প্রাইমারি Render ফ্রি সার্ভার। কোড পরিবর্তন ছাড়াই ৪টি পর্যন্ত URL যোগ করা যাবে।'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={autoPing}
              onChange={(e) => setAutoPing(e.target.checked)}
              className="h-4 w-4 accent-[#0B2E1F]"
            />
            {isEn ? 'Auto-ping 15s' : 'অটো পিং (১৫ সে.)'}
          </label>
          <Button onClick={pingAll} disabled={pinging} className="rounded-xl gap-1.5">
            <RefreshCw className={cn('h-4 w-4', pinging && 'animate-spin')} />
            {isEn ? 'Ping All' : 'সব পিং করুন'}
          </Button>
        </div>
      </div>

      {/* Node Health Cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        {nodes.map((n) => {
          const isDead = n.ok === false && n.fails >= 3;
          return (
            <Card
              key={n.url}
              className={cn(
                'p-5 space-y-3 shadow-soft',
                isDead && 'border-red-500/60 bg-red-500/5'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold truncate">{n.url}</p>
                  <p className="text-[11px] text-muted-foreground">
                    ID: <span className="font-mono">{n.instanceId}</span> · v{n.version}
                  </p>
                </div>
                {n.ok === null ? (
                  <Badge variant="muted">{isEn ? 'Idle' : 'অপেক্ষমাণ'}</Badge>
                ) : n.ok ? (
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Online
                  </Badge>
                ) : (
                  <Badge variant="danger" className="gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    {isDead ? 'DOWN (3+ fails)' : `Fail (${n.fails})`}
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                  <p className="text-[10px] text-muted-foreground">RTT</p>
                  <p className="font-mono text-sm font-bold tabular-nums">
                    {n.ok ? `${n.rttMs} ms` : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                  <p className="text-[10px] text-muted-foreground">DB ms</p>
                  <p className="font-mono text-sm font-bold tabular-nums">
                    {n.dbMs !== null ? `${n.dbMs} ms` : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Checked</p>
                  <p className="font-mono text-[11px] font-semibold">{n.lastChecked}</p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Configurable URLs + Frontend Env Generator */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-3 shadow-soft">
          <Label>{isEn ? 'Backend Server URLs (1 per line, max 4)' : 'ব্যাকএন্ড সার্ভার URL (প্রতি লাইনে ১টি, সর্বোচ্চ ৪টি)'}</Label>
          <textarea
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            rows={4}
            placeholder="https://khandani-api-1.onrender.com"
            className="w-full rounded-xl border border-input bg-background p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button variant="outline" size="sm" onClick={handleSaveList} className="rounded-xl">
            {isEn ? 'Save Server List' : 'সার্ভার তালিকা সংরক্ষণ'}
          </Button>
        </Card>

        <Card className="p-5 space-y-3 shadow-soft">
          <div className="flex items-center justify-between">
            <Label className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-[#A36F0D]" />
              {isEn ? 'Generated Frontend Env (No Secrets)' : 'ফ্রন্টএন্ড env (কোনো সিক্রেট নেই)'}
            </Label>
            <Button variant="outline" size="sm" onClick={copyEnv} className="rounded-xl gap-1">
              <Copy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed">
            {envSnippet}
          </pre>
          <Input type="hidden" value={urlsText} readOnly />
        </Card>
      </div>
    </div>
  );
}
