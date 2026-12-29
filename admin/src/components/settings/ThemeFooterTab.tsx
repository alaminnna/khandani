import { useState } from 'react';
import { Palette, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, Input, Label } from '@/components/ui/primitives';

export interface ThemeFooterConfig {
  primary: string;
  accent: string;
  cream_bg: string;
  dark_bg: string;
  heading_font: string;
  body_font: string;
  handwritten_font: string;
  eyebrow_bn: string;
  eyebrow_en: string;
  motto_line1_bn: string;
  motto_line2_bn: string;
  motto_line1_en: string;
  motto_line2_en: string;
  wordmark: string;
  facebook_url: string;
  support_phone: string;
}

const STORAGE_KEY = 'kf_theme_footer_v1';

const DEFAULTS: ThemeFooterConfig = {
  primary: '#0B2E1F',
  accent: '#D9A441',
  cream_bg: '#FBF6EC',
  dark_bg: '#071710',
  heading_font: 'Baloo Da 2',
  body_font: 'Hind Siliguri',
  handwritten_font: 'Kobiguru',
  eyebrow_bn: 'আমাদের ঐতিহ্য ও বিশুদ্ধতা',
  eyebrow_en: 'Khandani Foods · Dhaka',
  motto_line1_bn: 'খাঁটি স্বাদের',
  motto_line2_bn: 'বিশ্বস্ত ঠিকানা',
  motto_line1_en: 'Pure by',
  motto_line2_en: 'tradition',
  wordmark: 'khandani',
  facebook_url: 'https://www.facebook.com/food.khandani',
  support_phone: '+880 18 9631 5082',
};

const HEADING_FONTS = ['Baloo Da 2', 'Atma Bold', 'Hind Siliguri'];
const BODY_FONTS = ['Hind Siliguri'];
const HANDWRITTEN_FONTS = ['Kobiguru', 'TB Mainak Hatekhori', 'AlAmin Rough Bengali', 'Anabil'];

function loadConfig(): ThemeFooterConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<ThemeFooterConfig>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function ThemeFooterTab() {
  const [cfg, setCfg] = useState<ThemeFooterConfig>(loadConfig);
  const [previewDark, setPreviewDark] = useState(false);

  const handleSave = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // ignore
    }
    toast.success('Theme & Footer settings saved (syncs via PATCH /admin/settings/theme in live mode)');
  };

  const handleReset = () => {
    setCfg(DEFAULTS);
    toast.success('Restored brand default colors & fonts');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#A36F0D] dark:text-[#E3B341]" />
            Theme, Typography & Footer
          </h2>
          <p className="text-xs text-muted-foreground">
            Brand colors, self-hosted Bengali font pairings, and footer copy with live preview.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleReset} className="rounded-xl gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
          </Button>
          <Button type="button" size="sm" onClick={handleSave} className="rounded-xl gap-1.5">
            <Save className="h-3.5 w-3.5" /> Save Theme & Footer
          </Button>
        </div>
      </div>

      {/* Colors & Fonts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-4 shadow-soft">
          <h3 className="text-sm font-bold">Brand Color Tokens</h3>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ['primary', 'Primary (Forest Green)'],
                ['accent', 'Accent (Mustard Gold)'],
                ['cream_bg', 'Light Background (Cream)'],
                ['dark_bg', 'Dark Background (Night)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <Label className="text-xs">{label}</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={cfg[key]}
                    onChange={(e) => setCfg({ ...cfg, [key]: e.target.value })}
                    className="h-9 w-10 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                  />
                  <Input
                    value={cfg[key]}
                    onChange={(e) => setCfg({ ...cfg, [key]: e.target.value })}
                    className="h-9 font-mono text-xs rounded-xl"
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-4 shadow-soft">
          <h3 className="text-sm font-bold">Typography Pairing (Self-hosted)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Heading Font</Label>
              <select
                value={cfg.heading_font}
                onChange={(e) => setCfg({ ...cfg, heading_font: e.target.value })}
                className="h-9 w-full rounded-xl border border-input bg-background px-2 text-xs"
              >
                {HEADING_FONTS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Body Font</Label>
              <select
                value={cfg.body_font}
                onChange={(e) => setCfg({ ...cfg, body_font: e.target.value })}
                className="h-9 w-full rounded-xl border border-input bg-background px-2 text-xs"
              >
                {BODY_FONTS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Handwritten Accent</Label>
              <select
                value={cfg.handwritten_font}
                onChange={(e) => setCfg({ ...cfg, handwritten_font: e.target.value })}
                className="h-9 w-full rounded-xl border border-input bg-background px-2 text-xs"
              >
                {HANDWRITTEN_FONTS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground rounded-xl bg-muted/50 px-3 py-2">
            Bengali conjunct check: <strong className="text-foreground">খাঁটি সরিষার তেল, বিশ্বস্ত ঐতিহ্য ও প্রাকৃতিক ঝাঁজ।</strong>
          </p>
        </Card>
      </div>

      {/* Footer Content Editor */}
      <Card className="p-5 space-y-4 shadow-soft">
        <h3 className="text-sm font-bold">Footer Content & Socials (BN / EN)</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs">Eyebrow (BN)</Label>
            <Input value={cfg.eyebrow_bn} onChange={(e) => setCfg({ ...cfg, eyebrow_bn: e.target.value })} className="rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Motto Line 1 (BN)</Label>
            <Input value={cfg.motto_line1_bn} onChange={(e) => setCfg({ ...cfg, motto_line1_bn: e.target.value })} className="rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Motto Line 2 (BN)</Label>
            <Input value={cfg.motto_line2_bn} onChange={(e) => setCfg({ ...cfg, motto_line2_bn: e.target.value })} className="rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Eyebrow (EN)</Label>
            <Input value={cfg.eyebrow_en} onChange={(e) => setCfg({ ...cfg, eyebrow_en: e.target.value })} className="rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Motto Line 1 (EN)</Label>
            <Input value={cfg.motto_line1_en} onChange={(e) => setCfg({ ...cfg, motto_line1_en: e.target.value })} className="rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Motto Line 2 (EN)</Label>
            <Input value={cfg.motto_line2_en} onChange={(e) => setCfg({ ...cfg, motto_line2_en: e.target.value })} className="rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Giant Wordmark (a–z)</Label>
            <Input value={cfg.wordmark} onChange={(e) => setCfg({ ...cfg, wordmark: e.target.value.toLowerCase() })} className="font-mono rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Support Phone</Label>
            <Input value={cfg.support_phone} onChange={(e) => setCfg({ ...cfg, support_phone: e.target.value })} className="font-mono rounded-xl" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Facebook URL</Label>
            <Input value={cfg.facebook_url} onChange={(e) => setCfg({ ...cfg, facebook_url: e.target.value })} className="rounded-xl" />
          </div>
        </div>
      </Card>

      {/* Live Preview */}
      <Card className="p-5 space-y-3 shadow-soft">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Live Footer Preview</h3>
          <button
            type="button"
            onClick={() => setPreviewDark((v) => !v)}
            className="rounded-full border border-border px-3 py-1 text-xs font-semibold hover:bg-muted"
          >
            {previewDark ? 'Switch to Light Preview' : 'Switch to Dark Preview'}
          </button>
        </div>

        <div
          className="rounded-2xl border p-6 transition-colors"
          style={{
            backgroundColor: previewDark ? cfg.dark_bg : cfg.cream_bg,
            color: previewDark ? cfg.accent : cfg.primary,
            borderColor: previewDark ? '#1B3A2C' : '#E3DAC8',
          }}
        >
          <p className="text-xs font-semibold" style={{ color: previewDark ? '#E3B341' : '#A36F0D' }}>
            {cfg.eyebrow_bn}
          </p>
          <p className="mt-1 text-2xl sm:text-3xl font-bold leading-snug">
            {cfg.motto_line1_bn}
            <br />
            {cfg.motto_line2_bn}
          </p>
          <p
            className="mt-4 text-4xl sm:text-5xl font-black tracking-tight lowercase leading-none opacity-90"
            aria-hidden="true"
          >
            {cfg.wordmark || 'khandani'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px] opacity-80" style={{ borderColor: previewDark ? '#1B3A2C' : '#E3DAC8' }}>
            <span>© 2026 Khandani Foods · {cfg.support_phone}</span>
            <span>Facebook · Privacy · Delivery</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
