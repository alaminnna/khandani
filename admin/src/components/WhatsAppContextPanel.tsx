import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Clock, Loader2, MessageSquare, Send, AlertCircle } from 'lucide-react';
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

  const { data, isLoading } = useQuery({
    queryKey: ['wa-context', mode, id],
    queryFn: () =>
      mode === 'order' ? adminApi.getWaOrderContext(id) : adminApi.getWaCustomerContext(id),
    enabled: Boolean(id),
  });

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
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : isEn ? 'Send failed' : 'পাঠানো যায়নি');
    },
  });

  const messages = data?.messages ?? [];

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-bold">
            {isEn ? 'WhatsApp Chat' : 'হোয়াটসঅ্যাপ চ্যাট'}
          </h3>
          {data?.phone && (
            <span className="font-mono text-[11px] text-muted-foreground">{data.phone}</span>
          )}
        </div>
        <Link to="/whatsapp" className="text-xs font-semibold text-primary hover:underline">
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
                    {out && m.status === 'failed' && <AlertCircle className="h-3 w-3 text-red-200" />}
                    {out && m.status === 'queued' && <Clock className="h-3 w-3" />}
                    {out && (m.status === 'sent' || m.status === 'delivered' || m.status === 'read') && (
                      <CheckCheck className="h-3 w-3" />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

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
          placeholder={isEn ? 'Type WhatsApp message...' : 'হোয়াটসঅ্যাপ মেসেজ লিখুন...'}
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
