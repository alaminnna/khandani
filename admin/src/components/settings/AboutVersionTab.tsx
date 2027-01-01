import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  RefreshCw,
  Server,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';

function formatBuildTime(raw: string, isEn: boolean): string {
  if (!raw || raw === 'unknown') return isEn ? 'Unknown' : 'অজানা';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  try {
    return d.toLocaleString(isEn ? 'en-GB' : 'bn-BD', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return d.toISOString();
  }
}

function shortCommit(commit: string): string {
  if (!commit || commit === 'unknown') return 'unknown';
  return commit.slice(0, 7);
}

function CommitRow({
  label,
  commit,
  isEn,
}: {
  label: string;
  commit: string;
  isEn: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const canCopy = Boolean(commit && commit !== 'unknown');

  const handleCopy = async () => {
    if (!canCopy) return;
    try {
      await navigator.clipboard.writeText(commit);
      setCopied(true);
      toast.success(isEn ? 'Full commit hash copied' : 'পূর্ণ কমিট হ্যাশ কপি হয়েছে');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(isEn ? 'Could not copy to clipboard' : 'ক্লিপবোর্ডে কপি করা যায়নি');
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 py-2.5 last:border-b-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <code
          title={commit}
          className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground"
        >
          {shortCommit(commit)}
        </code>
        {canCopy && (
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground/80 transition hover:bg-muted"
            aria-label={isEn ? 'Copy full commit hash' : 'পূর্ণ কমিট হ্যাশ কপি করুন'}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{isEn ? 'Copied' : 'কপি হয়েছে'}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>{isEn ? 'Copy' : 'কপি'}</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function MetaRow({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 py-2.5 last:border-b-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs font-semibold text-foreground text-right">{value}</span>
    </div>
  );
}

export function AboutVersionTab() {
  const isEn = useIsEn();

  const adminVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
  const adminCommit = typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__ : 'unknown';
  const adminBuildTime = typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : 'unknown';

  const {
    data: backend,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-version'],
    queryFn: adminApi.getVersion,
    staleTime: 30_000,
    retry: 1,
  });

  const backendCommit = backend?.git_commit ?? '';
  const bothKnown =
    Boolean(adminCommit && adminCommit !== 'unknown') &&
    Boolean(backendCommit && backendCommit !== 'unknown');

  const commitsMatch =
    bothKnown &&
    (adminCommit === backendCommit ||
      shortCommit(adminCommit) === shortCommit(backendCommit));

  const dbStatusBadge = (status?: string) => {
    if (status === 'connected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {isEn ? 'Connected' : 'সংযুক্ত'}
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
          <XCircle className="h-3.5 w-3.5" />
          {isEn ? 'Error' : 'ত্রুটি'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
        <AlertTriangle className="h-3.5 w-3.5" />
        {isEn ? 'Disconnected' : 'বিচ্ছিন্ন'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">
            {isEn ? 'About & Build Version' : 'অ্যাপ ও বিল্ড ভার্সন'}
          </h3>
          <p className="text-xs text-muted-foreground">
            {isEn
              ? 'Automatic deployment metadata for the admin panel and backend API. Admin-only.'
              : 'অ্যাডমিন প্যানেল ও ব্যাকএন্ড API-এর স্বয়ংক্রিয় ডিপ্লয় তথ্য। শুধুমাত্র অ্যাডমিনের জন্য।'}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="h-9"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          {isEn ? 'Refresh' : 'রিফ্রেশ'}
        </Button>
      </div>

      {/* Commit sync status banner */}
      {bothKnown && !commitsMatch && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-bold">
              {isEn ? 'Deployment commit mismatch detected' : 'ডিপ্লয়মেন্ট কমিট অমিল পাওয়া গেছে'}
            </p>
            <p>
              {isEn
                ? `Admin frontend (${shortCommit(adminCommit)}) and backend API (${shortCommit(backendCommit)}) are running different commits. Wait for both deploys to finish or redeploy the older service.`
                : `অ্যাডমিন ফ্রন্টএন্ড (${shortCommit(adminCommit)}) এবং ব্যাকএন্ড API (${shortCommit(backendCommit)}) ভিন্ন কমিটে চলছে। উভয় ডিপ্লয় শেষ হওয়া পর্যন্ত অপেক্ষা করুন অথবা পুরোনো সার্ভিসটি পুনরায় ডিপ্লয় করুন।`}
            </p>
          </div>
        </div>
      )}

      {bothKnown && commitsMatch && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {isEn
              ? `Admin frontend and backend API are in sync on commit ${shortCommit(adminCommit)}.`
              : `অ্যাডমিন ফ্রন্টএন্ড ও ব্যাকএন্ড API একই কমিটে (${shortCommit(adminCommit)}) সিঙ্ক অবস্থায় আছে।`}
          </span>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {/* Admin Frontend Card */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold">
                {isEn ? 'Admin Frontend' : 'অ্যাডমিন ফ্রন্টএন্ড'}
              </h4>
              <p className="text-[11px] text-muted-foreground">
                {isEn ? 'Injected at build time' : 'বিল্ডের সময় যুক্ত'}
              </p>
            </div>
          </div>

          <div className="pt-1">
            <MetaRow
              label={isEn ? 'App Version' : 'অ্যাপ ভার্সন'}
              value={`v${adminVersion}`}
            />
            <CommitRow
              label={isEn ? 'Git Commit' : 'গিট কমিট'}
              commit={adminCommit}
              isEn={isEn}
            />
            <MetaRow
              label={isEn ? 'Build Date / Time (BDT)' : 'বিল্ড তারিখ / সময় (BDT)'}
              value={formatBuildTime(adminBuildTime, isEn)}
            />
          </div>
        </Card>

        {/* Backend API Card */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Server className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold">
                {isEn ? 'Backend API' : 'ব্যাকএন্ড API'}
              </h4>
              <p className="text-[11px] text-muted-foreground">
                {isEn ? 'GET /api/v1/version' : 'GET /api/v1/version'}
              </p>
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-3 pt-2" aria-busy="true">
              <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
            </div>
          ) : isError ? (
            <div className="space-y-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-800 dark:text-rose-200">
              <div className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    {isEn ? 'Failed to fetch backend version' : 'ব্যাকএন্ড ভার্সন আনা যায়নি'}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    {error instanceof Error ? error.message : String(error)}
                  </p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
                {isEn ? 'Retry' : 'পুনরায় চেষ্টা করুন'}
              </Button>
            </div>
          ) : backend ? (
            <div className="pt-1">
              <MetaRow
                label={isEn ? 'Backend Version' : 'ব্যাকএন্ড ভার্সন'}
                value={`v${backend.version}`}
              />
              <CommitRow
                label={isEn ? 'Git Commit' : 'গিট কমিট'}
                commit={backend.git_commit}
                isEn={isEn}
              />
              <MetaRow
                label={isEn ? 'Build Date / Time (BDT)' : 'বিল্ড তারিখ / সময় (BDT)'}
                value={formatBuildTime(backend.build_time, isEn)}
              />
              <MetaRow
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5" />
                    {isEn ? 'Database Status' : 'ডাটাবেজ স্ট্যাটাস'}
                  </span>
                }
                value={dbStatusBadge(backend.db_status)}
              />
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
