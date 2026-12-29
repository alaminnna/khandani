import { useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useIsEn } from '@/stores/langStore';
import { Button } from '@/components/ui/button';
import { Card, Input, Label, Textarea } from '@/components/ui/primitives';

interface StaticPageDoc {
  slug: string;
  label: string;
  title_bn: string;
  title_en: string;
  body_bn: string;
  body_en: string;
  seo_title: string;
  seo_description: string;
}

const PAGES_KEY = 'kf_static_pages_v1';

const DEFAULT_PAGES: StaticPageDoc[] = [
  {
    slug: 'about',
    label: 'About Us',
    title_bn: 'আমাদের সম্পর্কে',
    title_en: 'About Khandani Foods',
    body_bn: 'খানদানী ফুডস তৈরি হয়েছে সেই সব পরিবারের জন্য যারা খাঁটি ও আসল দেশি স্বাদকে গুরুত্ব দেন।',
    body_en: 'Khandani Foods is built for families who value pure, unadulterated Bangladeshi food.',
    seo_title: 'আমাদের সম্পর্কে — Khandani Foods',
    seo_description: 'ঐতিহ্যবাহী ঘানি ভাঙা খাঁটি সরিষার তেল ও প্রিমিয়াম খেজুর।',
  },
  {
    slug: 'delivery-return',
    label: 'Delivery & Return',
    title_bn: 'ডেলিভারি ও রিটার্ন নীতি',
    title_en: 'Delivery & Return Policy',
    body_bn: 'ডেলিভারি ম্যানের সামনে পণ্য দেখে নিন। কোনো সমস্যা থাকলে ২৪ ঘণ্টার মধ্যে কল করুন।',
    body_en: 'Inspect your parcel upon delivery. Call within 24 hours for free replacement if damaged.',
    seo_title: 'ডেলিভারি ও রিটার্ন নীতি — Khandani Foods',
    seo_description: 'ঢাকার ভিতরে ও বাইরে ওজন ভিত্তিক ডেলিভারি চার্জ ও সহজ রিটার্ন নীতি।',
  },
  {
    slug: 'contact',
    label: 'Contact Us',
    title_bn: 'যোগাযোগ করুন',
    title_en: 'Contact Us',
    body_bn: 'সকাল ১০টা – রাত ১০টা (সপ্তাহের প্রতিদিন)। ঢাকা, বাংলাদেশ।',
    body_en: '10:00 AM – 10:00 PM daily. Dhaka, Bangladesh.',
    seo_title: 'যোগাযোগ — Khandani Foods',
    seo_description: 'অর্ডার বা তথ্যের জন্য সরাসরি যোগাযোগ করুন।',
  },
  {
    slug: 'privacy',
    label: 'Privacy Policy',
    title_bn: 'প্রাইভেসি পলিসি',
    title_en: 'Privacy Policy',
    body_bn: 'আমরা কখনোই আপনার ব্যক্তিগত তথ্য তৃতীয় পক্ষের কাছে বিক্রি বা ভাড়া দিই না।',
    body_en: 'We never sell or rent your personal data to third parties.',
    seo_title: 'প্রাইভেসি পলিসি — Khandani Foods',
    seo_description: 'গ্রাহকের ব্যক্তিগত তথ্য সুরক্ষা ও গোপনীয়তা নীতিমালা।',
  },
];

export default function PagesEditorPage() {
  const isEn = useIsEn();
  const [pages, setPages] = useState<StaticPageDoc[]>(() => {
    try {
      const raw = localStorage.getItem(PAGES_KEY);
      return raw ? (JSON.parse(raw) as StaticPageDoc[]) : DEFAULT_PAGES;
    } catch {
      return DEFAULT_PAGES;
    }
  });
  const [selectedSlug, setSelectedSlug] = useState('about');
  const active = pages.find((p) => p.slug === selectedSlug) ?? pages[0];

  const updateField = (patch: Partial<StaticPageDoc>) => {
    setPages((prev) =>
      prev.map((p) => (p.slug === active.slug ? { ...p, ...patch } : p))
    );
  };

  const handleSave = () => {
    try {
      localStorage.setItem(PAGES_KEY, JSON.stringify(pages));
    } catch {
      // ignore
    }
    toast.success(
      isEn
        ? `Saved "${active.label}" (syncs with /pages API in live mode)`
        : `"${active.title_bn}" সংরক্ষিত হয়েছে`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Static Pages Editor' : 'স্ট্যাটিক পেজ এডিটর'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? 'Manage About, Delivery & Return, Contact, and Privacy pages in BN & EN.'
              : 'আমাদের সম্পর্কে, ডেলিভারি ও রিটার্ন, যোগাযোগ ও প্রাইভেসি পেজ বাংলা ও ইংরেজিতে আপডেট করুন।'}
          </p>
        </div>
        <Button onClick={handleSave} className="rounded-xl gap-1.5">
          <Save className="h-4 w-4" />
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
              'rounded-full border px-4 py-2 text-xs font-semibold transition-colors',
              selectedSlug === p.slug
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card hover:bg-muted'
            )}
          >
            {isEn ? p.label : p.title_bn}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-4 shadow-soft">
          <h2 className="text-sm font-bold text-[#A36F0D] dark:text-[#E3B341]">
            বাংলা কনটেন্ট (Default)
          </h2>
          <div className="space-y-1">
            <Label>শিরোনাম (BN)</Label>
            <Input
              value={active.title_bn}
              onChange={(e) => updateField({ title_bn: e.target.value })}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <Label>মূল বিবরণ (BN)</Label>
            <Textarea
              value={active.body_bn}
              onChange={(e) => updateField({ body_bn: e.target.value })}
              className="min-h-[180px] rounded-xl leading-relaxed"
            />
          </div>
        </Card>

        <Card className="p-5 space-y-4 shadow-soft">
          <h2 className="text-sm font-bold text-primary dark:text-emerald-400">
            English Content
          </h2>
          <div className="space-y-1">
            <Label>Title (EN)</Label>
            <Input
              value={active.title_en}
              onChange={(e) => updateField({ title_en: e.target.value })}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <Label>Body Copy (EN)</Label>
            <Textarea
              value={active.body_en}
              onChange={(e) => updateField({ body_en: e.target.value })}
              className="min-h-[180px] rounded-xl leading-relaxed"
            />
          </div>
        </Card>
      </div>

      <Card className="p-5 space-y-4 shadow-soft">
        <h2 className="text-sm font-bold">SEO Metadata (/{active.slug})</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>SEO Title</Label>
            <Input
              value={active.seo_title}
              onChange={(e) => updateField({ seo_title: e.target.value })}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <Label>Meta Description</Label>
            <Input
              value={active.seo_description}
              onChange={(e) => updateField({ seo_description: e.target.value })}
              className="rounded-xl"
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
