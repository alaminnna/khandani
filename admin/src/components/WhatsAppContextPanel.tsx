import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCheck,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';

interface Props {
  mode: 'order' | 'customer';
  id: string;
  orderNumber?: string;
}

export function WhatsAppContextPanel({ mode, id, orderNumber }: Props) {
  const isEn = useIsEn();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [selectedTpl, setSelectedTpl] = useState('');
  const [tplLang, setTplLang] = useState<'bn' | 'en'>(isEn ? 'en' : 'bn');
  const [previewLoading, setPreviewLoading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['wa-context', mode, id],
    queryFn: () =>
      mode === 'order' ? adminApi.getWaOrderContext(id) : adminApi.getWaCustomerContext(id),
    enabled: Boolean(id),
  });

  const { data: templates = [] } = useQuery({
    queryKey: ['wa-templates'],
    queryFn: adminApi.getWaTemplates,
    staleTime: 60_000,
  });

  const applyTemplate = async (eventKey: string, lang: 'bn' | 'en' = tplLang) => {
    setSelectedTpl(eventKey);
    if (!eventKey) return;
    const tpl = templates.find((t) => t.event_key === eventKey);
    if (!tpl) return;
    const rawBody = lang === 'en' ? tpl.body_en : tpl.body_bn;
    setPreviewLoading(true);
    try {
      const res = await adminApi.previewWaTemplate(
        rawBody,
        mode === 'order' ? id : undefined
      );
      setText(res.rendered || rawBody);
    } catch {
      const fallback = rawBody
        .replace(/\{name\}/g, data?.customer_name || '')
        .replace(/\{order_id\}/g, orderNumber || '');
      setText(fallback);
    } finally {
      setPreviewLoading(false);
    }
  };

  const sendMut = useMutation({
    mutationFn: () =>
      adminApi.sendWaMessage({
        phone: data!.phone,
        body: text.trim(),
        order_id: mode === 'order' ? id : undefined,
        order_number:
          mode === 'order'
            ? orderNumber ||
              (data && 'order_number' in data && typeof data.order_number === 'string'
                ? data.order_number
                : undefined)
            : undefined,
        customer_name: data?.customer_name,
      }),
    onSuccess: (res) => {
      setText('');
      setSelectedTpl('');
      if (res.status === 'sent') {
        toast.success(isEn ? 'WhatsApp message sent' : 'হোয়াটসঅ্যাপ মেসেজ পাঠানো হয়েছে');
      } else {
        toast.info(
          res.error_reason ||
            (isEn ? 'Message queued (engine not connected yet)' : 'মেসেজ কিউতে রাখা হয়েছে')
        );
      }
      qc.invalidateQueries({ queryKey: ['wa-context', mode, id] });
      qc.invalidateQueries({ queryKey: ['wa-summary'] });
      qc.invalidateQueries({ queryKey: ['wa-queue'] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Send failed' : 'পাঠানো যায়নি');
    },
  });

  const messages = data?.messages ?? [];

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-4 w-4 shrink-0 text-emerald-600" />
          <h3 className="text-sm font-bold truncate">
            {isEn ? 'WhatsApp Chat' : 'হোয়াটসঅ্যাপ চ্যাট'}
          </h3>
          {data?.phone && (
            <span className="font-mono text-[11px] text-muted-foreground truncate">
              {data.phone}
            </span>
          )}
        </div>
        <Link to="/whatsapp" className="text-xs font-semibold text-primary hover:underline shrink-0">
          {isEn ? 'Open Inbox →' : 'ইনবক্স খুলুন →'}
        </Link>
      </div>

      <div className="max-h-60 overflow-y-auto space-y-2 p-4 bg-muted/20">
        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-4">
            {isEn ? 'Loading chat...' : 'চ্যাট লোড হচ্ছে...'}
          </p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">
            {isEn
              ? 'No WhatsApp messages logged yet.'
              : 'এখনো কোনো হোয়াটসঅ্যাপ মেসেজ নেই।'}
          </p>
        ) : (
          messages.map((m) => {
            const out = m.direction === 'outbound';
            return (
              <div key={m.id} className={cn('flex', out ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3 py-2 text-xs space-y-1',
                    out
                      ? 'bg-emerald-600 text-white'
                      : 'bg-card border border-border text-foreground'
                  )}
                >
                  <p className="whitespace-pre-wrap">{m.body}</p>
                  <div
                    className={cn(
                      'flex items-center justify-end gap-1 text-[10px]',
                      out ? 'text-white/80' : 'text-muted-foreground'
                    )}
                  >
                    <span>{formatDateTime(m.created_at)}</span>
                    {out && m.status === 'failed' && (
                      <span className="inline-flex items-center gap-0.5 text-red-200">
                        <AlertCircle className="h-3 w-3" /> failed
                      </span>
                    )}
                    {out && m.status === 'queued' && (
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3" /> queued
                      </span>
                    )}
                    {out &&
                      (m.status === 'sent' ||
                        m.status === 'delivered' ||
                        m.status === 'read') && <CheckCheck className="h-3 w-3" />}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Template Picker with live variable preview */}
      {templates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-3 py-2">
          <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <select
            aria-label={isEn ? 'Choose message template' : 'মেসেজ টেমপ্লেট বেছে নিন'}
            value={selectedTpl}
            onChange={(e) => void applyTemplate(e.target.value)}
            className="flex-1 min-w-[160px] h-8 rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="">
              {isEn ? 'Insert template…' : 'টেমপ্লেট নির্বাচন করুন…'}
            </option>
            {templates.map((tpl) => (
              <option key={tpl.event_key} value={tpl.event_key}>
                {isEn ? tpl.label_en : tpl.label_bn}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-md border border-border bg-background overflow-hidden text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setTplLang('bn');
                if (selectedTpl) void applyTemplate(selectedTpl, 'bn');
              }}
              className={cn(
                'px-2 py-1',
                tplLang === 'bn' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              )}
            >
              BN
            </button>
            <button
              type="button"
              onClick={() => {
                setTplLang('en');
                if (selectedTpl) void applyTemplate(selectedTpl, 'en');
              }}
              className={cn(
                'px-2 py-1',
                tplLang === 'en' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              )}
            >
              EN
            </button>
          </div>
          {previewLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
        </div>
      )}

      <form
        className="flex items-center gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || !data?.phone) return;
          sendMut.mutate();
        }}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={isEn ? 'Type WhatsApp message or pick template…' : 'মেসেজ লিখুন বা টেমপ্লেট বাছাই করুন…'}
          className="flex-1"
        />
        <Button type="submit" size="sm" disabled={sendMut.isPending || !text.trim() || !data?.phone}>
          {sendMut.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {isEn ? 'Send' : 'পাঠান'}
        </Button>
      </form>
    </Card>
  );
}
