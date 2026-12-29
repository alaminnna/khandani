import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Edit,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Monitor,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { assetUrl, cn } from '@/lib/utils';
import type { HeroSlide } from '@/types/api';
import { MediaPicker } from '@/components/MediaPicker';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Modal, Textarea } from '@/components/ui/primitives';

export default function HeroSlidesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<HeroSlide> | null>(null);
  const [previewMode, setPreviewMode] = useState<'pc' | 'phone'>('pc');
  const [previewLang, setPreviewLang] = useState<'bn' | 'en'>('bn');
  const [revealedSlideIds, setRevealedSlideIds] = useState<Record<string, boolean>>({});
  const [loadModalBg, setLoadModalBg] = useState(false);

  const { data: slides = [] } = useQuery({
    queryKey: ['admin-hero-slides'],
    queryFn: adminApi.getHeroSlides,
  });

  const saveMut = useMutation({
    mutationFn: (s: Partial<HeroSlide>) =>
      s.id ? adminApi.updateHeroSlide(s.id, s) : adminApi.createHeroSlide(s),
    onSuccess: () => {
      toast.success('Hero slide saved');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['admin-hero-slides'] });
    },
  });

  const delMut = useMutation({
    mutationFn: adminApi.deleteHeroSlide,
    onSuccess: () => {
      toast.success('Slide deleted');
      qc.invalidateQueries({ queryKey: ['admin-hero-slides'] });
    },
  });

  const reorder = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    await adminApi.updateHeroSlide(slides[idx].id, { order: target });
    await adminApi.updateHeroSlide(slides[target].id, { order: idx });
    qc.invalidateQueries({ queryKey: ['admin-hero-slides'] });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Hero Slides CMS</h1>
          <p className="text-sm text-muted-foreground">
            Edit BN/EN headlines, badges, buttons, overlay darkness & alignment with live preview.
          </p>
        </div>
        <Button
          onClick={() =>
            setEditing({
              badge_bn: 'ঘানি ভাঙা খাঁটি সরিষার তেল',
              badge_en: 'Cold-pressed · 100% pure',
              title_bn: '',
              title_en: '',
              subtitle_bn: '',
              subtitle_en: '',
              button_text_bn: 'এখনই অর্ডার করুন',
              button_text_en: 'Order Now',
              button_link: '/products',
              secondary_button_text_bn: 'অর্ডার ট্র্যাক',
              secondary_button_text_en: 'Track Order',
              secondary_button_link: '/track',
              text_align: 'left',
              overlay_opacity: 70,
              image: 'images/202612291111_hero-banner_optimized.jpg',
              active: true,
            })
          }
        >
          <Plus className="h-4 w-4" /> Add Slide
        </Button>
      </div>

      <div className="space-y-4">
        {slides.map((s, idx) => (
          <Card key={s.id} className="overflow-hidden grid md:grid-cols-3">
            <div className="aspect-[16/9] md:aspect-auto bg-muted overflow-hidden flex flex-col items-center justify-center gap-2 p-4 relative">
              {revealedSlideIds[s.id] ? (
                <>
                  <img
                    src={assetUrl(s.image)}
                    alt={s.title_en}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover absolute inset-0"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedSlideIds((prev) => ({ ...prev, [s.id]: false }))
                    }
                    className="relative z-10 inline-flex items-center gap-1 rounded-lg border border-white/30 bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-black/80"
                  >
                    <EyeOff className="h-3.5 w-3.5" /> Hide
                  </button>
                </>
              ) : (
                <>
                  <ImageIcon className="h-7 w-7 text-muted-foreground" />
                  <p className="max-w-full truncate font-mono text-[10px] text-muted-foreground px-2">
                    {s.image.split('/').pop()}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedSlideIds((prev) => ({ ...prev, [s.id]: true }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold hover:bg-muted"
                  >
                    <Eye className="h-3.5 w-3.5 text-[#A36F0D] dark:text-[#E3B341]" /> Load Preview
                  </button>
                </>
              )}
            </div>
            <div className="p-5 md:col-span-2 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={s.active ? 'success' : 'muted'}>{s.active ? 'Active' : 'Hidden'}</Badge>
                  <span className="text-xs text-muted-foreground">
                    Order #{idx + 1} · Align: {s.text_align || 'left'} · Overlay: {s.overlay_opacity ?? 70}%
                  </span>
                </div>
                <h2 className="text-base font-bold font-bn">{s.title_bn || s.title_en}</h2>
                <p className="text-xs text-muted-foreground">{s.title_en}</p>
                <p className="text-xs text-primary font-medium pt-1">
                  Primary: {s.button_text_bn || s.button_text_en} → {s.button_link}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => reorder(idx, -1)} disabled={idx === 0}>
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="sm" onClick={() => reorder(idx, 1)} disabled={idx === slides.length - 1}>
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLoadModalBg(false);
                    setEditing(s);
                  }}
                >
                  <Edit className="h-3.5 w-3.5" /> Edit & Preview
                </Button>
                <Button variant="outline" size="sm" onClick={() => saveMut.mutate({ id: s.id, active: !s.active })}>
                  {s.active ? 'Disable' : 'Enable'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (confirm('Delete slide?')) delMut.mutate(s.id);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-500" />
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <Modal open wide onClose={() => setEditing(null)} title={editing.id ? 'Edit Hero Slide' : 'New Hero Slide'}>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate(editing);
            }}
          >
            {/* Live Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label>Live Preview</Label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLoadModalBg((v) => !v)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:bg-muted"
                  >
                    {loadModalBg ? (
                      <>
                        <EyeOff className="h-3 w-3" /> Hide Image
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3 text-[#A36F0D] dark:text-[#E3B341]" /> Load Image
                      </>
                    )}
                  </button>
                  <div className="inline-flex rounded-lg border border-border p-0.5 text-[11px]">
                    <button type="button" onClick={() => setPreviewLang('bn')} className={cn('px-2 py-0.5 rounded font-semibold', previewLang === 'bn' && 'bg-primary text-primary-foreground')}>BN</button>
                    <button type="button" onClick={() => setPreviewLang('en')} className={cn('px-2 py-0.5 rounded font-semibold', previewLang === 'en' && 'bg-primary text-primary-foreground')}>EN</button>
                  </div>
                  <div className="inline-flex rounded-lg border border-border p-0.5">
                    <button type="button" onClick={() => setPreviewMode('pc')} className={cn('p-1 rounded', previewMode === 'pc' && 'bg-primary text-primary-foreground')} aria-label="PC preview"><Monitor className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setPreviewMode('phone')} className={cn('p-1 rounded', previewMode === 'phone' && 'bg-primary text-primary-foreground')} aria-label="Phone preview"><Smartphone className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
              <div className={cn('relative mx-auto overflow-hidden rounded-xl border border-border bg-[#101812] text-white transition-all', previewMode === 'phone' ? 'max-w-[300px] h-[240px]' : 'w-full h-[220px]')}>
                {loadModalBg && editing.image && (
                  <img
                    src={assetUrl(editing.image)}
                    alt="Preview"
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover opacity-75"
                  />
                )}
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      editing.text_align === 'center'
                        ? `rgba(16,24,18,${(editing.overlay_opacity ?? 70) / 100})`
                        : `linear-gradient(90deg, rgba(16,24,18,${Math.min(0.95, (editing.overlay_opacity ?? 70) / 100 + 0.15)}) 0%, rgba(16,24,18,0.2) 100%)`,
                  }}
                />
                <div className={cn('relative z-10 flex h-full flex-col justify-center p-5 space-y-2', editing.text_align === 'center' && 'items-center text-center')}>
                  <span className="inline-block w-fit rounded border border-amber-300/40 bg-black/40 px-2 py-0.5 text-[10px] text-amber-200 font-bn">
                    {previewLang === 'bn' ? editing.badge_bn : editing.badge_en}
                  </span>
                  <p className={cn('font-bold leading-tight font-bn', previewMode === 'phone' ? 'text-base' : 'text-xl')}>
                    {previewLang === 'bn' ? editing.title_bn || editing.title_en : editing.title_en}
                  </p>
                  <p className="text-[11px] text-white/80 line-clamp-2 max-w-md font-bn">
                    {previewLang === 'bn' ? editing.subtitle_bn || editing.subtitle_en : editing.subtitle_en}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <span className="rounded bg-amber-500 px-3 py-1 text-[10px] font-bold text-black font-bn">
                      {previewLang === 'bn' ? editing.button_text_bn : editing.button_text_en}
                    </span>
                    <span className="rounded border border-white/40 px-3 py-1 text-[10px] font-bn">
                      {previewLang === 'bn' ? editing.secondary_button_text_bn : editing.secondary_button_text_en}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Badge / Pill (BN)</Label>
                <Input value={editing.badge_bn || ''} onChange={(e) => setEditing({ ...editing, badge_bn: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Badge / Pill (EN)</Label>
                <Input value={editing.badge_en || ''} onChange={(e) => setEditing({ ...editing, badge_en: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Headline (BN) *</Label>
                <Input required value={editing.title_bn || ''} onChange={(e) => setEditing({ ...editing, title_bn: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Headline (EN) *</Label>
                <Input required value={editing.title_en || ''} onChange={(e) => setEditing({ ...editing, title_en: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Subtitle (BN)</Label>
                <Textarea value={editing.subtitle_bn || ''} onChange={(e) => setEditing({ ...editing, subtitle_bn: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Subtitle (EN)</Label>
                <Textarea value={editing.subtitle_en || ''} onChange={(e) => setEditing({ ...editing, subtitle_en: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Primary Button (BN)</Label>
                <Input value={editing.button_text_bn || ''} onChange={(e) => setEditing({ ...editing, button_text_bn: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Primary Button (EN)</Label>
                <Input value={editing.button_text_en || ''} onChange={(e) => setEditing({ ...editing, button_text_en: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Primary Link</Label>
                <Input value={editing.button_link || ''} onChange={(e) => setEditing({ ...editing, button_link: e.target.value })} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Background Image (Media Library — Metadata-First)</Label>
                <MediaPicker
                  label="Hero Background"
                  value={editing.image || ''}
                  allowEmpty={false}
                  onChange={(url) => {
                    setLoadModalBg(false);
                    setEditing({ ...editing, image: url });
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label>Text Alignment</Label>
                <select
                  value={editing.text_align || 'left'}
                  onChange={(e) => setEditing({ ...editing, text_align: e.target.value as 'left' | 'center' })}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Overlay Darkness ({editing.overlay_opacity ?? 70}%)</Label>
                <input
                  type="range"
                  min={25}
                  max={90}
                  value={editing.overlay_opacity ?? 70}
                  onChange={(e) => setEditing({ ...editing, overlay_opacity: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit">Save Hero Slide</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
