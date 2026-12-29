import { CheckCircle2, Clock, Copy, Loader2, RefreshCw, ShieldAlert, Zap } from 'lucide-react';
import { toast } from 'sonner';
import type { IntegrationCardMeta } from '@/types/api';
import { cn, formatRelativeTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label } from '@/components/ui/primitives';

export function StatusPill({ meta }: { meta: IntegrationCardMeta }) {
  if (meta.status === 'connected') {
    return (
      <Badge variant="success" className="gap-1">
        <CheckCircle2 className="h-3 w-3" /> Connected
      </Badge>
    );
  }
  if (meta.status === 'error') {
    return (
      <Badge variant="danger" className="gap-1">
        <ShieldAlert className="h-3 w-3" /> Error
      </Badge>
    );
  }
  return <Badge variant="muted">Not configured</Badge>;
}

export function IntegrationCard({
  title,
  description,
  helpText,
  enabled,
  onToggle,
  meta,
  onTest,
  testing,
  children,
}: {
  title: string;
  description: string;
  helpText?: string;
  enabled?: boolean;
  onToggle?: (next: boolean) => void;
  meta?: IntegrationCardMeta;
  onTest?: () => void;
  testing?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-foreground">{title}</h3>
            {meta && <StatusPill meta={meta} />}
          </div>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {onTest && (
            <Button type="button" variant="outline" size="sm" onClick={onTest} disabled={testing}>
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
              Test
            </Button>
          )}
          {onToggle !== undefined && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(enabled)}
              onClick={() => onToggle(!enabled)}
              className={cn(
                'relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                enabled ? 'bg-primary' : 'bg-muted-foreground/30'
              )}
            >
              <span
                className={cn(
                  'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                  enabled ? 'translate-x-6' : 'translate-x-1'
                )}
              />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">{children}</div>

      {(helpText || meta?.last_tested_at) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
          <span>{helpText || meta?.last_message}</span>
          {meta?.last_tested_at && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3 w-3" /> Tested {formatRelativeTime(meta.last_tested_at)}
            </span>
          )}
        </div>
      )}
    </Card>
  );
}

export function SecretInput({
  label,
  masked,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  masked: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        {masked && (
          <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
            Saved: {masked}
          </span>
        )}
      </div>
      <Input
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={masked ? 'Leave blank to keep existing secret' : placeholder || 'Enter secret key'}
        autoComplete="new-password"
      />
    </div>
  );
}

export function CopyField({ label, value, onRegenerate }: { label: string; value: string; onRegenerate?: () => void }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs bg-muted/40" />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => {
            navigator.clipboard.writeText(value);
            toast.success('Copied to clipboard');
          }}
          aria-label={`Copy ${label}`}
        >
          <Copy className="h-4 w-4" />
        </Button>
        {onRegenerate && (
          <Button type="button" variant="outline" size="icon" onClick={onRegenerate} title="Regenerate token">
            <RefreshCw className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
