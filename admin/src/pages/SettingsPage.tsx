import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CreditCard,
  Globe,
  Info,
  Lock,
  Megaphone,
  MessageSquare,
  Palette,
  Save,
  Shield,
  Store,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn, formatBdt } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import type { CourierProvider, IntegrationsSettings } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Card, Input, Label, Textarea } from '@/components/ui/primitives';
import { CopyField, IntegrationCard, SecretInput } from '@/components/settings/IntegrationCard';
import { AboutVersionTab } from '@/components/settings/AboutVersionTab';
import { ThemeFooterTab } from '@/components/settings/ThemeFooterTab';
import { UsersSecurityTab } from '@/components/settings/UsersSecurityTab';

type TabKey =
  | 'analytics'
  | 'courier'
  | 'sms'
  | 'payments'
  | 'marketing'
  | 'seo'
  | 'theme'
  | 'store'
  | 'users'
  | 'about';

const TABS: Array<{ key: TabKey; label: string; icon: typeof Activity; ownerOnly?: boolean }> = [
  { key: 'analytics', label: 'Analytics & Tracking', icon: Activity },
  { key: 'courier', label: 'Courier', icon: Truck },
  { key: 'sms', label: 'SMS', icon: MessageSquare },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'marketing', label: 'Marketing', icon: Megaphone },
  { key: 'seo', label: 'SEO', icon: Globe },
  { key: 'theme', label: 'Theme & Footer', icon: Palette },
  { key: 'store', label: 'Store', icon: Store },
  { key: 'users', label: 'Users & Security', icon: Shield, ownerOnly: true },
  { key: 'about', label: 'About', icon: Info },
];

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>('store');
  const [form, setForm] = useState<IntegrationsSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<Record<string, string>>({});

  const { data } = useQuery({
    queryKey: ['admin-integrations'],
    queryFn: adminApi.getIntegrations,
  });

  useEffect(() => {
    if (data && !dirty) setForm(data);
  }, [data, dirty]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const saveMut = useMutation({
    mutationFn: (payload: Partial<IntegrationsSettings>) => adminApi.updateIntegrations(payload),
    onSuccess: (updated) => {
      setForm(updated);
      setSecrets({});
      setDirty(false);
      toast.success('Settings saved & secrets masked');
      qc.invalidateQueries({ queryKey: ['admin-integrations'] });
      qc.invalidateQueries({ queryKey: ['admin-audit-log'] });
    },
  });

  const runTest = async (key: string) => {
    setTestingKey(key);
    try {
      const res = await adminApi.testIntegration(key);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      qc.invalidateQueries({ queryKey: ['admin-integrations'] });
    } finally {
      setTestingKey(null);
    }
  };

  if (user?.role !== 'owner') {
    return (
      <Card className="mx-auto max-w-md p-10 text-center space-y-3">
        <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="text-xl font-bold">Owner Access Required</h1>
        <p className="text-sm text-muted-foreground">
          Only the store owner can modify integrations, API secrets, SMS templates, and security settings.
        </p>
      </Card>
    );
  }

  if (!form) return null;

  const setSec = (k: string, v: string) => {
    setSecrets((s) => ({ ...s, [k]: v }));
    setDirty(true);
  };

  const handleSaveCurrent = () => {
    saveMut.mutate({
      analytics: {
        ...form.analytics,
        ...(secrets.meta_capi_token ? { meta_capi_token: secrets.meta_capi_token } : {}),
      },
      courier: {
        ...form.courier,
        ...(secrets.steadfast_api_key ? { steadfast_api_key: secrets.steadfast_api_key } : {}),
        ...(secrets.steadfast_secret ? { steadfast_secret: secrets.steadfast_secret } : {}),
        ...(secrets.steadfast_webhook_token ? { steadfast_webhook_token: secrets.steadfast_webhook_token } : {}),
        ...(secrets.pathao_client_id ? { pathao_client_id: secrets.pathao_client_id } : {}),
        ...(secrets.pathao_client_secret ? { pathao_client_secret: secrets.pathao_client_secret } : {}),
        ...(secrets.pathao_webhook_secret ? { pathao_webhook_secret: secrets.pathao_webhook_secret } : {}),
      },
      sms: {
        ...form.sms,
        ...(secrets.sms_api_key ? { api_key: secrets.sms_api_key } : {}),
      },
      payments: {
        ...form.payments,
        ...(secrets.bkash_app_key ? { bkash_app_key: secrets.bkash_app_key } : {}),
        ...(secrets.bkash_app_secret ? { bkash_app_secret: secrets.bkash_app_secret } : {}),
        ...(secrets.bkash_password ? { bkash_password: secrets.bkash_password } : {}),
        ...(secrets.nagad_public_key ? { nagad_public_key: secrets.nagad_public_key } : {}),
        ...(secrets.nagad_private_key ? { nagad_private_key: secrets.nagad_private_key } : {}),
        ...(secrets.sslcommerz_store_id ? { sslcommerz_store_id: secrets.sslcommerz_store_id } : {}),
        ...(secrets.sslcommerz_store_password ? { sslcommerz_store_password: secrets.sslcommerz_store_password } : {}),
      },
      marketing: form.marketing,
      seo: form.seo,
      store: form.store,
    });
  };

  const doubleTrackWarning =
    form.analytics.gtm_enabled &&
    (form.analytics.ga4_enabled || form.analytics.meta_pixel_enabled);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings & Integrations</h1>
          <p className="text-sm text-muted-foreground">
            Manage tracking pixels, couriers, SMS, payment gateways, coupons, SEO, and security. Secrets are write-only and masked.
          </p>
        </div>
        {tab !== 'users' && (
          <Button onClick={handleSaveCurrent} disabled={saveMut.isPending}>
            <Save className="h-4 w-4" />
            {dirty ? 'Save Changes *' : 'Save Settings'}
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all',
              tab === key
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'border border-border bg-card text-foreground/80 hover:bg-muted'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* 1. Analytics & Tracking */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          {doubleTrackWarning && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Double-tracking warning</p>
                <p className="mt-0.5">
                  Both <strong>Google Tag Manager</strong> and direct <strong>GA4 / Meta Pixel</strong> are enabled. If your GTM container also fires those tags, events will be counted twice. Disable the duplicate tags in either GTM or here.
                </p>
              </div>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <IntegrationCard
              title="Google Tag Manager (GTM)"
              description="Load analytics & marketing tags centrally from one container."
              helpText="Get GTM-XXXX from tagmanager.google.com → Container ID."
              enabled={form.analytics.gtm_enabled}
              onToggle={(v) => { setForm({ ...form, analytics: { ...form.analytics, gtm_enabled: v } }); setDirty(true); }}
              meta={form.analytics.gtm_meta}
              onTest={() => runTest('gtm')}
              testing={testingKey === 'gtm'}
            >
              <div className="space-y-1.5">
                <Label>Container ID</Label>
                <Input
                  value={form.analytics.gtm_container_id}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, gtm_container_id: e.target.value } }); setDirty(true); }}
                  placeholder="GTM-KMHWLN56"
                />
              </div>
            </IntegrationCard>

            <IntegrationCard
              title="Google Analytics 4 (GA4)"
              description="Track view_item, add_to_cart, begin_checkout & purchase events."
              helpText="Find G-XXXX in GA4 → Admin → Data Streams → Web."
              enabled={form.analytics.ga4_enabled}
              onToggle={(v) => { setForm({ ...form, analytics: { ...form.analytics, ga4_enabled: v } }); setDirty(true); }}
              meta={form.analytics.ga4_meta}
              onTest={() => runTest('ga4')}
              testing={testingKey === 'ga4'}
            >
              <div className="space-y-1.5">
                <Label>Measurement ID</Label>
                <Input
                  value={form.analytics.ga4_measurement_id}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, ga4_measurement_id: e.target.value } }); setDirty(true); }}
                  placeholder="G-CY0C2YLGVD"
                />
              </div>
            </IntegrationCard>

            <IntegrationCard
              title="Meta (Facebook) Pixel"
              description="Browser-side Pixel events deduplicated with CAPI via event_id."
              helpText="Copy Pixel ID from Meta Events Manager → Data Sources."
              enabled={form.analytics.meta_pixel_enabled}
              onToggle={(v) => { setForm({ ...form, analytics: { ...form.analytics, meta_pixel_enabled: v } }); setDirty(true); }}
              meta={form.analytics.meta_pixel_meta}
              onTest={() => runTest('meta_pixel')}
              testing={testingKey === 'meta_pixel'}
            >
              <div className="space-y-1.5">
                <Label>Pixel ID</Label>
                <Input
                  value={form.analytics.meta_pixel_id}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, meta_pixel_id: e.target.value } }); setDirty(true); }}
                  placeholder="123456789012345"
                />
              </div>
            </IntegrationCard>

            <IntegrationCard
              title="Meta Conversions API (CAPI)"
              description="Server-side events sent by the Rust backend (POST /events)."
              helpText="Generate token in Meta Events Manager → Settings → Conversions API."
              enabled={form.analytics.meta_capi_enabled}
              onToggle={(v) => { setForm({ ...form, analytics: { ...form.analytics, meta_capi_enabled: v } }); setDirty(true); }}
              meta={form.analytics.meta_capi_meta}
              onTest={() => runTest('meta_capi')}
              testing={testingKey === 'meta_capi'}
            >
              <SecretInput
                label="Access Token (write-only)"
                masked={form.analytics.meta_capi_token_masked}
                value={secrets.meta_capi_token || ''}
                onChange={(v) => setSec('meta_capi_token', v)}
                placeholder="EAAG..."
              />
              <div className="space-y-1.5">
                <Label>Test Event Code (optional)</Label>
                <Input
                  value={form.analytics.meta_capi_test_code}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, meta_capi_test_code: e.target.value } }); setDirty(true); }}
                  placeholder="TEST12345"
                />
              </div>
            </IntegrationCard>

            <IntegrationCard
              title="TikTok Pixel"
              description="Track storefront conversions for TikTok Ads."
              enabled={form.analytics.tiktok_pixel_enabled}
              onToggle={(v) => { setForm({ ...form, analytics: { ...form.analytics, tiktok_pixel_enabled: v } }); setDirty(true); }}
              meta={form.analytics.tiktok_pixel_meta}
              onTest={() => runTest('tiktok_pixel')}
              testing={testingKey === 'tiktok_pixel'}
            >
              <div className="space-y-1.5">
                <Label>TikTok Pixel ID</Label>
                <Input
                  value={form.analytics.tiktok_pixel_id}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, tiktok_pixel_id: e.target.value } }); setDirty(true); }}
                  placeholder="CXXXXXXXXXXXX"
                />
              </div>
            </IntegrationCard>

            <IntegrationCard
              title="Search Console, Clarity & Consent"
              description="Optional verification meta tags, heatmaps & GDPR/cookie consent."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Google Search Console tag</Label>
                  <Input
                    value={form.analytics.gsc_verification}
                    onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, gsc_verification: e.target.value } }); setDirty(true); }}
                    placeholder="verification code"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Microsoft Clarity ID</Label>
                  <Input
                    value={form.analytics.clarity_id}
                    onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, clarity_id: e.target.value } }); setDirty(true); }}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium pt-1">
                <input
                  type="checkbox"
                  checked={form.analytics.cookie_consent_enabled}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, cookie_consent_enabled: e.target.checked } }); setDirty(true); }}
                />
                Require cookie consent banner before firing browser tracking scripts
              </label>
            </IntegrationCard>
          </div>

          <Card className="p-5 space-y-3 border-amber-500/30">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              <h3 className="text-sm font-bold">Custom Head / Body Scripts (Owner Only)</h3>
            </div>
            <p className="text-xs text-muted-foreground">Only paste trusted scripts. Malicious code can break checkout or steal customer data.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Custom &lt;head&gt; script</Label>
                <Textarea
                  className="font-mono text-xs min-h-[100px]"
                  value={form.analytics.custom_head_script}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, custom_head_script: e.target.value } }); setDirty(true); }}
                  placeholder="<!-- Custom head snippet -->"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Custom &lt;body&gt; end script</Label>
                <Textarea
                  className="font-mono text-xs min-h-[100px]"
                  value={form.analytics.custom_body_script}
                  onChange={(e) => { setForm({ ...form, analytics: { ...form.analytics, custom_body_script: e.target.value } }); setDirty(true); }}
                  placeholder="<!-- Custom body snippet -->"
                />
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* 2. Courier */}
      {tab === 'courier' && (
        <div className="space-y-5">
          <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <div className="flex items-center gap-2">
                <Label>Default Courier:</Label>
                <select
                  value={form.courier.default_courier}
                  onChange={(e) => { setForm({ ...form, courier: { ...form.courier, default_courier: e.target.value as CourierProvider } }); setDirty(true); }}
                  className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="steadfast">Steadfast Courier</option>
                  <option value="pathao">Pathao Courier</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.courier.auto_confirm}
                  onChange={(e) => { setForm({ ...form, courier: { ...form.courier, auto_confirm: e.target.checked } }); setDirty(true); }}
                />
                Auto-confirm new orders (off by default)
              </label>
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <IntegrationCard
              title="Steadfast Courier"
              description={`Balance: ${formatBdt(form.courier.steadfast_balance_bdt)} · COD Charge ${form.courier.steadfast_cod_charge_pct}%`}
              enabled={form.courier.steadfast_enabled}
              onToggle={(v) => { setForm({ ...form, courier: { ...form.courier, steadfast_enabled: v } }); setDirty(true); }}
              meta={form.courier.steadfast_meta}
              onTest={() => runTest('steadfast')}
              testing={testingKey === 'steadfast'}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <SecretInput label="API Key" masked={form.courier.steadfast_api_key_masked} value={secrets.steadfast_api_key || ''} onChange={(v) => setSec('steadfast_api_key', v)} />
                <SecretInput label="Secret Key" masked={form.courier.steadfast_secret_masked} value={secrets.steadfast_secret || ''} onChange={(v) => setSec('steadfast_secret', v)} />
              </div>
              <CopyField
                label="Webhook URL"
                value={form.courier.steadfast_webhook_url}
                onRegenerate={async () => {
                  const res = await adminApi.regenerateWebhookToken('steadfast');
                  toast.success(`New webhook token generated (${res.masked})`);
                  qc.invalidateQueries({ queryKey: ['admin-integrations'] });
                }}
              />
              <SecretInput label="Webhook Auth Token" masked={form.courier.steadfast_webhook_token_masked} value={secrets.steadfast_webhook_token || ''} onChange={(v) => setSec('steadfast_webhook_token', v)} />
            </IntegrationCard>

            <IntegrationCard
              title="Pathao Courier"
              description={`Balance: ${formatBdt(form.courier.pathao_balance_bdt)} · ${form.courier.pathao_sandbox ? 'Sandbox' : 'Live'}`}
              enabled={form.courier.pathao_enabled}
              onToggle={(v) => { setForm({ ...form, courier: { ...form.courier, pathao_enabled: v } }); setDirty(true); }}
              meta={form.courier.pathao_meta}
              onTest={() => runTest('pathao')}
              testing={testingKey === 'pathao'}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <SecretInput label="Client ID" masked={form.courier.pathao_client_id_masked} value={secrets.pathao_client_id || ''} onChange={(v) => setSec('pathao_client_id', v)} />
                <SecretInput label="Client Secret" masked={form.courier.pathao_client_secret_masked} value={secrets.pathao_client_secret || ''} onChange={(v) => setSec('pathao_client_secret', v)} />
                <div className="space-y-1.5">
                  <Label>Merchant Email</Label>
                  <Input value={form.courier.pathao_merchant_email} onChange={(e) => { setForm({ ...form, courier: { ...form.courier, pathao_merchant_email: e.target.value } }); setDirty(true); }} />
                </div>
                <div className="space-y-1.5">
                  <Label>Default Store</Label>
                  <select
                    value={form.courier.pathao_store_id}
                    onChange={(e) => { setForm({ ...form, courier: { ...form.courier, pathao_store_id: e.target.value } }); setDirty(true); }}
                    className="h-9 w-full rounded-lg border border-input bg-background px-2 text-xs"
                  >
                    {form.courier.pathao_stores.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <CopyField
                label="Webhook URL"
                value={form.courier.pathao_webhook_url}
                onRegenerate={async () => {
                  const res = await adminApi.regenerateWebhookToken('pathao');
                  toast.success(`New webhook secret generated (${res.masked})`);
                  qc.invalidateQueries({ queryKey: ['admin-integrations'] });
                }}
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.courier.pathao_sandbox}
                  onChange={(e) => { setForm({ ...form, courier: { ...form.courier, pathao_sandbox: e.target.checked } }); setDirty(true); }}
                />
                Sandbox test mode
              </label>
            </IntegrationCard>
          </div>
        </div>
      )}

      {/* 3. SMS */}
      {tab === 'sms' && (
        <IntegrationCard
          title="SMS Gateway & Templates"
          description={form.sms.balance_bdt !== null ? `Current Balance: ${formatBdt(form.sms.balance_bdt)}` : 'Send automated order status SMS'}
          enabled={form.sms.enabled}
          onToggle={(v) => { setForm({ ...form, sms: { ...form.sms, enabled: v } }); setDirty(true); }}
          meta={form.sms.meta}
          onTest={() => runTest('sms')}
          testing={testingKey === 'sms'}
          helpText="Placeholders: {name}, {order_number}, {total}, {tracking_code}, {courier}"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Provider</Label>
              <select
                value={form.sms.provider}
                onChange={(e) => { setForm({ ...form, sms: { ...form.sms, provider: e.target.value as 'generic_http' | 'ssl_wireless' | 'bulksmsbd' } }); setDirty(true); }}
                className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
              >
                <option value="bulksmsbd">BulkSMSBD</option>
                <option value="ssl_wireless">SSL Wireless</option>
                <option value="generic_http">Generic HTTP</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Sender ID</Label>
              <Input value={form.sms.sender_id} onChange={(e) => { setForm({ ...form, sms: { ...form.sms, sender_id: e.target.value } }); setDirty(true); }} />
            </div>
            <SecretInput label="API Key" masked={form.sms.api_key_masked} value={secrets.sms_api_key || ''} onChange={(v) => setSec('sms_api_key', v)} />
          </div>
          <div className="space-y-1.5">
            <Label>API Endpoint URL</Label>
            <Input value={form.sms.api_url} onChange={(e) => { setForm({ ...form, sms: { ...form.sms, api_url: e.target.value } }); setDirty(true); }} />
          </div>
          <div className="grid gap-4 md:grid-cols-2 pt-2">
            {(['confirmed', 'shipped', 'delivered', 'cancelled'] as const).map((tpl) => {
              const txt = form.sms.templates[tpl];
              const segments = Math.max(1, Math.ceil(txt.length / 160));
              return (
                <div key={tpl} className="space-y-1">
                  <div className="flex justify-between">
                    <Label className="capitalize">Order {tpl}</Label>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {txt.length} chars · {segments} SMS
                    </span>
                  </div>
                  <Textarea
                    value={txt}
                    onChange={(e) => {
                      setForm({ ...form, sms: { ...form.sms, templates: { ...form.sms.templates, [tpl]: e.target.value } } });
                      setDirty(true);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </IntegrationCard>
      )}

      {/* 4. Payments */}
      {tab === 'payments' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <IntegrationCard
            title="Cash on Delivery & Manual Advance"
            description="Standard COD plus optional bKash/Nagad delivery-charge verification at checkout."
            enabled={form.payments.cod_enabled}
            onToggle={(v) => { setForm({ ...form, payments: { ...form.payments, cod_enabled: v } }); setDirty(true); }}
          >
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={form.payments.advance_delivery_manual_enabled}
                onChange={(e) => { setForm({ ...form, payments: { ...form.payments, advance_delivery_manual_enabled: e.target.checked } }); setDirty(true); }}
              />
              Require advance delivery charge via manual bKash/Nagad
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>bKash Personal/Merchant No.</Label>
                <Input value={form.payments.bkash_manual_number} onChange={(e) => { setForm({ ...form, payments: { ...form.payments, bkash_manual_number: e.target.value } }); setDirty(true); }} />
              </div>
              <div className="space-y-1">
                <Label>Nagad Number</Label>
                <Input value={form.payments.nagad_manual_number} onChange={(e) => { setForm({ ...form, payments: { ...form.payments, nagad_manual_number: e.target.value } }); setDirty(true); }} />
              </div>
            </div>
          </IntegrationCard>

          <IntegrationCard
            title="bKash PGW"
            description={
              !form.payments.bkash_pgw_enabled || !form.payments.bkash_app_key_masked
                ? 'Not configured — add merchant keys to enable'
                : form.payments.bkash_pgw_sandbox
                ? 'Sandbox mode active'
                : 'Live mode'
            }
            enabled={form.payments.bkash_pgw_enabled}
            onToggle={(v) => { setForm({ ...form, payments: { ...form.payments, bkash_pgw_enabled: v } }); setDirty(true); }}
            meta={form.payments.bkash_meta}
            onTest={() => runTest('bkash')}
            testing={testingKey === 'bkash'}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <SecretInput label="App Key" masked={form.payments.bkash_app_key_masked} value={secrets.bkash_app_key || ''} onChange={(v) => setSec('bkash_app_key', v)} />
              <SecretInput label="App Secret" masked={form.payments.bkash_app_secret_masked} value={secrets.bkash_app_secret || ''} onChange={(v) => setSec('bkash_app_secret', v)} />
              <div className="space-y-1">
                <Label>Username</Label>
                <Input value={form.payments.bkash_username} onChange={(e) => { setForm({ ...form, payments: { ...form.payments, bkash_username: e.target.value } }); setDirty(true); }} />
              </div>
              <SecretInput label="Password" masked={form.payments.bkash_password_masked} value={secrets.bkash_password || ''} onChange={(v) => setSec('bkash_password', v)} />
            </div>
          </IntegrationCard>

          <IntegrationCard
            title="Nagad PGW"
            description="Merchant API keys (masked)."
            enabled={form.payments.nagad_enabled}
            onToggle={(v) => { setForm({ ...form, payments: { ...form.payments, nagad_enabled: v } }); setDirty(true); }}
            meta={form.payments.nagad_meta}
            onTest={() => runTest('nagad')}
            testing={testingKey === 'nagad'}
          >
            <div className="space-y-1">
              <Label>Merchant ID</Label>
              <Input value={form.payments.nagad_merchant_id} onChange={(e) => { setForm({ ...form, payments: { ...form.payments, nagad_merchant_id: e.target.value } }); setDirty(true); }} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SecretInput label="Public Key" masked={form.payments.nagad_public_key_masked} value={secrets.nagad_public_key || ''} onChange={(v) => setSec('nagad_public_key', v)} />
              <SecretInput label="Private Key" masked={form.payments.nagad_private_key_masked} value={secrets.nagad_private_key || ''} onChange={(v) => setSec('nagad_private_key', v)} />
            </div>
          </IntegrationCard>

          <IntegrationCard
            title="SSLCommerz"
            description={
              !form.payments.sslcommerz_enabled || !form.payments.sslcommerz_store_id_masked
                ? 'Not configured — add store credentials to enable'
                : form.payments.sslcommerz_sandbox
                ? 'Sandbox mode active'
                : 'Live mode'
            }
            enabled={form.payments.sslcommerz_enabled}
            onToggle={(v) => { setForm({ ...form, payments: { ...form.payments, sslcommerz_enabled: v } }); setDirty(true); }}
            meta={form.payments.sslcommerz_meta}
            onTest={() => runTest('sslcommerz')}
            testing={testingKey === 'sslcommerz'}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <SecretInput label="Store ID" masked={form.payments.sslcommerz_store_id_masked} value={secrets.sslcommerz_store_id || ''} onChange={(v) => setSec('sslcommerz_store_id', v)} />
              <SecretInput label="Store Password" masked={form.payments.sslcommerz_store_password_masked} value={secrets.sslcommerz_store_password || ''} onChange={(v) => setSec('sslcommerz_store_password', v)} />
            </div>
          </IntegrationCard>
        </div>
      )}

      {/* 5. Marketing */}
      {tab === 'marketing' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <IntegrationCard
              title="Floating Chat & Promo Bar"
              description="WhatsApp button, click-to-call, Messenger plugin & top promo bar."
              enabled={form.marketing.promo_bar.enabled}
              onToggle={(v) => { setForm({ ...form, marketing: { ...form.marketing, promo_bar: { ...form.marketing.promo_bar, enabled: v } } }); setDirty(true); }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Promo Text (EN)</Label>
                  <Input value={form.marketing.promo_bar.text_en} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, promo_bar: { ...form.marketing.promo_bar, text_en: e.target.value } } }); setDirty(true); }} />
                </div>
                <div className="space-y-1">
                  <Label>Promo Text (BN)</Label>
                  <Input value={form.marketing.promo_bar.text_bn} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, promo_bar: { ...form.marketing.promo_bar, text_bn: e.target.value } } }); setDirty(true); }} />
                </div>
                <div className="space-y-1">
                  <Label>WhatsApp Number</Label>
                  <Input value={form.marketing.whatsapp_number} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, whatsapp_number: e.target.value } }); setDirty(true); }} />
                </div>
                <div className="space-y-1">
                  <Label>Bar BG Color</Label>
                  <Input type="color" value={form.marketing.promo_bar.bg_color} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, promo_bar: { ...form.marketing.promo_bar, bg_color: e.target.value } } }); setDirty(true); }} className="h-9 p-1" />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 text-xs pt-1">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={form.marketing.whatsapp_button_enabled} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, whatsapp_button_enabled: e.target.checked } }); setDirty(true); }} />
                  Floating WhatsApp
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={form.marketing.call_button_enabled} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, call_button_enabled: e.target.checked } }); setDirty(true); }} />
                  Floating Call
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={form.marketing.messenger_enabled} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, messenger_enabled: e.target.checked } }); setDirty(true); }} />
                  Messenger Plugin
                </label>
              </div>
            </IntegrationCard>

            <IntegrationCard
              title="Popup Offer Modal"
              description="Show a timed discount popup to storefront visitors."
              enabled={form.marketing.popup_offer.enabled}
              onToggle={(v) => { setForm({ ...form, marketing: { ...form.marketing, popup_offer: { ...form.marketing.popup_offer, enabled: v } } }); setDirty(true); }}
            >
              <div className="space-y-2">
                <Label>Offer Text</Label>
                <Input value={form.marketing.popup_offer.text} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, popup_offer: { ...form.marketing.popup_offer, text: e.target.value } } }); setDirty(true); }} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Delay (seconds)</Label>
                  <Input type="number" value={form.marketing.popup_offer.delay_seconds} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, popup_offer: { ...form.marketing.popup_offer, delay_seconds: Number(e.target.value) } } }); setDirty(true); }} />
                </div>
                <label className="flex items-center gap-2 text-xs pt-5">
                  <input type="checkbox" checked={form.marketing.popup_offer.once_per_session} onChange={(e) => { setForm({ ...form, marketing: { ...form.marketing, popup_offer: { ...form.marketing.popup_offer, once_per_session: e.target.checked } } }); setDirty(true); }} />
                  Once per session
                </label>
              </div>
            </IntegrationCard>
          </div>
          <Card className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Coupons &amp; Discounts</h3>
              <p className="text-xs text-muted-foreground">
                Managed in one place on the Coupons page (restrictions, usage counts, and active toggle).
              </p>
            </div>
            <a
              href="/coupons"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              Open Coupons →
            </a>
          </Card>
        </div>
      )}

      {/* 6. SEO */}
      {tab === 'seo' && (
        <Card className="p-5 space-y-4">
          <h3 className="text-sm font-bold">Default Storefront SEO & Indexing</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Meta Title (EN)</Label>
              <Input value={form.seo.default_title_en} onChange={(e) => { setForm({ ...form, seo: { ...form.seo, default_title_en: e.target.value } }); setDirty(true); }} />
            </div>
            <div className="space-y-1.5">
              <Label>Meta Title (BN)</Label>
              <Input value={form.seo.default_title_bn} onChange={(e) => { setForm({ ...form, seo: { ...form.seo, default_title_bn: e.target.value } }); setDirty(true); }} />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><Label>Meta Description (EN)</Label><span className="text-[10px] text-muted-foreground">{form.seo.default_description_en.length}/160</span></div>
              <Textarea value={form.seo.default_description_en} onChange={(e) => { setForm({ ...form, seo: { ...form.seo, default_description_en: e.target.value } }); setDirty(true); }} />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><Label>Meta Description (BN)</Label><span className="text-[10px] text-muted-foreground">{form.seo.default_description_bn.length}/160</span></div>
              <Textarea value={form.seo.default_description_bn} onChange={(e) => { setForm({ ...form, seo: { ...form.seo, default_description_bn: e.target.value } }); setDirty(true); }} />
            </div>
            <div className="space-y-1.5">
              <Label>Canonical Domain</Label>
              <Input value={form.seo.canonical_domain} onChange={(e) => { setForm({ ...form, seo: { ...form.seo, canonical_domain: e.target.value } }); setDirty(true); }} />
            </div>
            <CopyField label="Sitemap URL (backend-generated)" value={form.seo.sitemap_url} />
          </div>
          <div className="space-y-1.5">
            <Label>robots.txt</Label>
            <Textarea className="font-mono text-xs min-h-[110px]" value={form.seo.robots_txt} onChange={(e) => { setForm({ ...form, seo: { ...form.seo, robots_txt: e.target.value } }); setDirty(true); }} />
          </div>
        </Card>
      )}

      {/* 7. Store */}
      {tab === 'store' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-bold">Store Identity & Delivery Rules</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1"><Label>Site Name (EN)</Label><Input value={form.store.site_name} onChange={(e) => { setForm({ ...form, store: { ...form.store, site_name: e.target.value } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Site Name (BN)</Label><Input value={form.store.site_name_bn} onChange={(e) => { setForm({ ...form, store: { ...form.store, site_name_bn: e.target.value } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Support Phone</Label><Input value={form.store.phone} onChange={(e) => { setForm({ ...form, store: { ...form.store, phone: e.target.value } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Inside Dhaka (৳)</Label><Input type="number" value={form.store.delivery_inside_dhaka_bdt} onChange={(e) => { setForm({ ...form, store: { ...form.store, delivery_inside_dhaka_bdt: Number(e.target.value) } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Outside Dhaka (৳)</Label><Input type="number" value={form.store.delivery_outside_dhaka_bdt} onChange={(e) => { setForm({ ...form, store: { ...form.store, delivery_outside_dhaka_bdt: Number(e.target.value) } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Free Delivery Threshold (৳)</Label><Input type="number" value={form.store.free_delivery_threshold_bdt} onChange={(e) => { setForm({ ...form, store: { ...form.store, free_delivery_threshold_bdt: Number(e.target.value) } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Min Order Amount (৳)</Label><Input type="number" value={form.store.min_order_amount_bdt} onChange={(e) => { setForm({ ...form, store: { ...form.store, min_order_amount_bdt: Number(e.target.value) } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Max Qty per Item</Label><Input type="number" value={form.store.max_qty_per_item} onChange={(e) => { setForm({ ...form, store: { ...form.store, max_qty_per_item: Number(e.target.value) } }); setDirty(true); }} /></div>
              <div className="space-y-1"><Label>Delivery ETA Text</Label><Input value={form.store.delivery_eta_text} onChange={(e) => { setForm({ ...form, store: { ...form.store, delivery_eta_text: e.target.value } }); setDirty(true); }} /></div>
            </div>
            <div className="flex flex-wrap gap-5 text-xs pt-2">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.store.order_note_required} onChange={(e) => { setForm({ ...form, store: { ...form.store, order_note_required: e.target.checked } }); setDirty(true); }} />Require order note</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.store.phone_otp_enabled} onChange={(e) => { setForm({ ...form, store: { ...form.store, phone_otp_enabled: e.target.checked } }); setDirty(true); }} />Phone OTP verification (ready)</label>
              <label className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300"><input type="checkbox" checked={form.store.maintenance_mode} onChange={(e) => { setForm({ ...form, store: { ...form.store, maintenance_mode: e.target.checked } }); setDirty(true); }} />Maintenance mode</label>
            </div>
            {form.store.maintenance_mode && (
              <div className="space-y-1">
                <Label>Maintenance Message</Label>
                <Input value={form.store.maintenance_message} onChange={(e) => { setForm({ ...form, store: { ...form.store, maintenance_message: e.target.value } }); setDirty(true); }} />
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Theme & Footer */}
      {tab === 'theme' && <ThemeFooterTab />}

      {/* 8. Users & Security */}
      {tab === 'users' && <UsersSecurityTab integrations={form} />}

      {/* 9. About / Version */}
      {tab === 'about' && <AboutVersionTab />}
    </div>
  );
}
