import type { Metadata } from 'next';
import { Facebook, Mail, MapPin, Phone, Clock } from 'lucide-react';
import { getPublicSettings } from '@/lib/api-server';
import { Bi, DocsHeader, DocsSection } from '@/components/DocsPageShell';

export const metadata: Metadata = {
  title: 'যোগাযোগ (Contact Us) — Khandani Food BD',
  description: 'অর্ডার, ডেলিভারি বা যেকোনো তথ্যের জন্য খানদানী ফুডের হটলাইন +880 18 9631 5082 বা info@khandanifood.bd ইমেইলে যোগাযোগ করুন।',
  keywords: [
    'Khandani Food BD contact',
    'খানদানী ফুড যোগাযোগ',
    'info@khandanifood.bd',
    'খানদানী ফুড ফোন নম্বর',
  ],
  alternates: { canonical: '/contact' },
  openGraph: {
    url: '/contact',
    title: 'যোগাযোগ — Khandani Food BD',
    description: 'হটলাইন +880 18 9631 5082 · info@khandanifood.bd · সকাল ১০টা – রাত ১০টা (প্রতিদিন)।',
  },
};

export default async function ContactPage() {
  const s = await getPublicSettings();
  const tel = s.support_phone.replace(/\s/g, '');
  const email = s.support_email || 'info@khandanifood.bd';

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
      <DocsHeader
        eyebrowBn="সহায়তা ও যোগাযোগ"
        eyebrowEn="Support & Contact"
        titleBn="যোগাযোগ করুন"
        titleEn="Contact Us"
        subtitleBn="অর্ডার, ডেলিভারি স্ট্যাটাস, পণ্যের তথ্য বা যেকোনো অভিযোগ জানাতে সরাসরি আমাদের সাথে যোগাযোগ করুন।"
        subtitleEn="Reach out directly for orders, delivery updates, product questions, or feedback."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <a
          href={`tel:${tel}`}
          className="rounded-2xl border border-border bg-card p-6 space-y-2 hover:border-[#D9A441] transition-colors"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-[#A36F0D] dark:text-[#E3B341]">
            <Phone className="h-5 w-5" />
          </span>
          <p className="font-bn text-xs font-semibold text-muted-foreground">
            <Bi bn="ফোন সাপোর্ট" en="Phone Support" />
          </p>
          <p className="font-mono text-base font-bold text-foreground">{s.support_phone}</p>
        </a>

        <a
          href={`mailto:${email}`}
          className="rounded-2xl border border-border bg-card p-6 space-y-2 hover:border-[#D9A441] transition-colors"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-[#A36F0D] dark:text-[#E3B341]">
            <Mail className="h-5 w-5" />
          </span>
          <p className="font-bn text-xs font-semibold text-muted-foreground">
            <Bi bn="ইমেইল সাপোর্ট" en="Email Support" />
          </p>
          <p className="font-mono text-sm font-bold text-foreground break-all">{email}</p>
        </a>

        <a
          href={s.facebook}
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl border border-border bg-card p-6 space-y-2 hover:border-[#D9A441] transition-colors"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-[#A36F0D] dark:text-[#E3B341]">
            <Facebook className="h-5 w-5" />
          </span>
          <p className="font-bn text-xs font-semibold text-muted-foreground">
            <Bi bn="ফেসবুক পেজ" en="Facebook Page" />
          </p>
          <p className="text-sm font-semibold text-foreground break-all">
            {s.facebook}
          </p>
        </a>
      </div>

      <DocsSection number="01" titleBn="ঠিকানা ও সময়" titleEn="Address & Hours">
        <p className="flex items-start gap-2.5">
          <MapPin className="h-4 w-4 mt-1 shrink-0 text-[#A36F0D] dark:text-[#E3B341]" />
          <span>
            <Bi bn={`${s.address_bn} (${s.address})`} en={s.address} />
          </span>
        </p>
        <p className="flex items-start gap-2.5">
          <Clock className="h-4 w-4 mt-1 shrink-0 text-[#A36F0D] dark:text-[#E3B341]" />
          <span>
            <Bi
              bn="সকাল ১০টা – রাত ১০টা (সপ্তাহের প্রতিদিন)"
              en="10:00 AM – 10:00 PM (Every day, Asia/Dhaka)"
            />
          </span>
        </p>
      </DocsSection>
    </article>
  );
}
