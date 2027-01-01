import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Textarea } from '@/components/ui/primitives';

interface StaticPageDoc {
  slug: string;
  label: string;
  title_bn: string;
  title_en: string;
  body_bn: string;
  body_en: string;
}

const DEFAULT_PAGES: StaticPageDoc[] = [
  {
    slug: 'about',
    label: 'About Us',
    title_bn: 'আমাদের সম্পর্কে',
    title_en: 'About Khandani Food',
    body_bn: 'খানদানী ফুড তৈরি হয়েছে সেই সব পরিবারের জন্য যারা খাঁটি ও আসল দেশি স্বাদকে গুরুত্ব দেন।',
    body_en: 'Khandani Food is built for families who value pure, unadulterated Bangladeshi food.',
  },
  {
    slug: 'delivery-return',
    label: 'Delivery & Return',
    title_bn: 'ডেলিভারি ও রিটার্ন নীতি',
    title_en: 'Delivery & Return Policy',
    body_bn: 'ডেলিভারি ম্যানের সামনে পণ্য দেখে নিন। কোনো সমস্যা থাকলে ২৪ ঘণ্টার মধ্যে কল করুন।',
    body_en: 'Inspect your parcel upon delivery. Call within 24 hours for free replacement if damaged.',
  },
  {
    slug: 'contact',
    label: 'Contact Us',
    title_bn: 'যোগাযোগ করুন',
    title_en: 'Contact Us',
    body_bn: 'সকাল ১০টা – রাত ১০টা (সপ্তাহের প্রতিদিন)। ঢাকা, বাংলাদেশ। ফোন: +880 18 9631 5082',
    body_en: '10:00 AM – 10:00 PM daily. Dhaka, Bangladesh. Phone: +880 18 9631 5082',
  },
  {
    slug: 'privacy',
    label: 'Privacy Policy',
    title_bn: 'প্রাইভেসি পলিসি',
    title_en: 'Privacy Policy',
    body_bn:
      'আমরা অর্ডার প্রক্রিয়াকরণ, ডেলিভারি ও গ্রাহক সেবার জন্য শুধুমাত্র আপনার নাম, মোবাইল নম্বর ও ঠিকানা সংগ্রহ করি। আমরা কখনোই আপনার ব্যক্তিগত তথ্য তৃতীয় পক্ষের কাছে বিক্রি বা ভাড়া দিই না। তথ্য সংশোধন বা মুছে ফেলতে +880 18 9631 5082 নম্বরে যোগাযোগ করুন।',
    body_en:
      'We collect only your name, phone number, and delivery address to process and deliver orders and provide customer support. We never sell or rent your personal data to third parties. Contact +880 18 9631 5082 to request updates or deletion.',
  },
  {
    slug: 'terms',
    label: 'Terms & Conditions',
    title_bn: 'শর্তাবলী (Terms)',
    title_en: 'Terms & Conditions',
    body_bn:
      'khandanifood.bd থেকে অর্ডার করার মাধ্যমে আপনি আমাদের ক্যাশ অন ডেলিভারি, ওজন-ভিত্তিক ডেলিভারি চার্জ ও ২৪ ঘণ্টার রিটার্ন নীতিমালার সাথে সম্মত হচ্ছেন। পণ্যের প্রাপ্যতা ও মূল্য যেকোনো সময় হালনাগাদ হতে পারে।',
    body_en:
      'By placing an order on khandanifood.bd, you agree to our Cash on Delivery, weight-based delivery slab, and 24-hour inspection/return policies. Product availability and pricing may be updated at any time.',
  },
];

export default function PagesEditorPage() {
  const isEn = useIsEn();
  const [pages, setPages] = useState<StaticPageDoc[]>(DEFAULT_PAGES);
  const [selectedSlug, setSelectedSlug] = useState('about');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const active = pages.find((p) => p.slug === selectedSlug) ?? pages[0];

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const updateField = (patch: Partial<StaticPageDoc>) => {
    setDirty(true);
    setPages((prev) =>
      prev.map((p) => (p.slug === active.slug ? { ...p, ...patch } : p))
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminApi.savePage(active.slug, {
        title_bn: active.title_bn,
        title_en: active.title_en,
        body_bn: active.body_bn,
        body_en: active.body_en,
      });
      setDirty(false);
      toast.success(
        isEn
          ? `Saved "${active.label}" to database`
          : `"${active.title_bn}" ডাটাবেসে সংরক্ষিত হয়েছে`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save page');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            {isEn ? 'Static Pages Editor' : 'স্ট্যাটিক পেজ এডিটর'}
            {dirty && <Badge variant="warning">{isEn ? 'Unsaved' : 'অসংরক্ষিত'}</Badge>}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Manage About, Delivery & Return, Contact, Privacy, and Terms pages in BN & EN.'
              : 'আমাদের সম্পর্কে, ডেলিভারি ও রিটার্ন, যোগাযোগ, প্রাইভেসি ও শর্তাবলী পেজ আপডেট করুন।'}
          </p>
        </div>
        <Button onClick={() => void handleSave()} disabled={saving} className="rounded-xl gap-1.5">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {isEn ? 'Save Page' : 'সংরক্ষণ করুন'}
        </Button>
      </div>

      {/* Page Selector Pills */}
      <div className="flex flex-wrap gap-2">
        {pages.map((p) => (
          <button
            key={p.slug}
            type="button"
            onClick={() => setSelectedSlug(p.slug)}
            className={cn(
              'rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors',
              p.slug === selectedSlug
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card hover:bg-muted'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="text-base font-bold">{active.label}</h2>
          <span className="font-mono text-xs text-muted-foreground">/{active.slug}</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{isEn ? 'Title (BN)' : 'শিরোনাম (বাংলা)'}</Label>
            <Input value={active.title_bn} onChange={(e) => updateField({ title_bn: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>{isEn ? 'Title (EN)' : 'শিরোনাম (ইংরেজি)'}</Label>
            <Input value={active.title_en} onChange={(e) => updateField({ title_en: e.target.value })} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>{isEn ? 'Content (BN)' : 'মূল লেখা (বাংলা)'}</Label>
          <Textarea rows={7} value={active.body_bn} onChange={(e) => updateField({ body_bn: e.target.value })} />
        </div>

        <div className="space-y-1.5">
          <Label>{isEn ? 'Content (EN)' : 'মূল লেখা (ইংরেজি)'}</Label>
          <Textarea rows={7} value={active.body_en} onChange={(e) => updateField({ body_en: e.target.value })} />
        </div>
      </Card>
    </div>
  );
}
