import type { Metadata } from 'next';
import { getPublicSettings } from '@/lib/api-server';
import { Bi, DocsHeader, DocsSection } from '@/components/DocsPageShell';

export const metadata: Metadata = {
  title: 'প্রাইভেসি পলিসি (Privacy Policy) — খানদানী ফুডস',
  description: 'খানদানী ফুডস গ্রাহকের ব্যক্তিগত তথ্য সুরক্ষা, কুকিজ, অর্ডার ডেটা ও গোপনীয়তা নীতিমালা।',
  keywords: [
    'Khandani Foods privacy policy',
    'খানদানী ফুডস প্রাইভেসি পলিসি',
    'তথ্য সুরক্ষা নীতিমালা',
  ],
  alternates: { canonical: '/privacy' },
  openGraph: {
    url: '/privacy',
    title: 'প্রাইভেসি পলিসি — খানদানী ফুডস',
    description: 'আমরা কখনোই গ্রাহকের ব্যক্তিগত তথ্য তৃতীয় পক্ষের কাছে বিক্রি বা ভাড়া দিই না।',
  },
};

export default async function PrivacyPage() {
  const s = await getPublicSettings();

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
      <DocsHeader
        eyebrowBn="গোপনীয়তা ও নিরাপত্তা"
        eyebrowEn="Privacy & Security"
        titleBn="প্রাইভেসি পলিসি"
        titleEn="Privacy Policy"
        subtitleBn="আপনার ব্যক্তিগত তথ্যের সুরক্ষা আমাদের কাছে অত্যন্ত গুরুত্বপূর্ণ। আমরা কীভাবে তথ্য সংগ্রহ ও ব্যবহার করি তা এখানে স্পষ্টভাবে উল্লেখ করা হয়েছে।"
        subtitleEn="Protecting your personal information is a top priority. This policy explains clearly what data we collect and how we use it."
      />

      <div className="space-y-5">
        <DocsSection
          number="01"
          titleBn="আমরা কী তথ্য সংগ্রহ করি"
          titleEn="Information We Collect"
        >
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <Bi
                bn="অর্ডার প্রক্রিয়াকরণের জন্য: নাম, মোবাইল নম্বর, সম্পূর্ণ ঠিকানা, বিভাগ/জেলা/উপজেলা।"
                en="For order fulfillment: full name, mobile number, delivery address, division/district/upazila."
              />
            </li>
            <li>
              <Bi
                bn="ডেলিভারি চার্জ অনুমানের জন্য (ঐচ্ছিক): আপনার অনুমতি সাপেক্ষে GPS অবস্থান অথবা সার্ভার-সাইড IP এর মাধ্যমে আনুমানিক জেলা। কোনো থার্ড-পার্টি লোকেশন ট্র্যাকার ব্রাউজারে চলে না।"
                en="For delivery zone estimation (optional): approximate district via server-side IP lookup or GPS only if you explicitly grant permission."
              />
            </li>
            <li>
              <Bi
                bn="পছন্দ সংরক্ষণ: কার্ট আইটেম, ভাষা (বাংলা/EN) এবং ডার্ক/লাইট থিম আপনার ব্রাউজারের localStorage এ সংরক্ষিত থাকে।"
                en="Preferences: cart items, selected language (BN/EN), and dark/light theme are stored locally in your browser."
              />
            </li>
          </ul>
        </DocsSection>

        <DocsSection
          number="02"
          titleBn="তথ্য কীভাবে ব্যবহৃত হয়"
          titleEn="How We Use Your Data"
        >
          <p>
            <Bi
              bn="সংগৃহীত তথ্য কেবলমাত্র আপনার অর্ডার নিশ্চিত করা, কুরিয়ারে বুকিং দেওয়া (যেমন: Steadfast/Pathao), ডেলিভারি সংক্রান্ত কল/SMS পাঠানো এবং গ্রাহক সহায়তা প্রদানের জন্য ব্যবহৃত হয়।"
              en="Collected data is used strictly to confirm your order, book courier delivery (e.g., Steadfast/Pathao), send order status updates, and provide customer support."
            />
          </p>
          <p className="rounded-xl border border-emerald-700/30 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-sm font-semibold text-emerald-900 dark:text-emerald-300">
            <Bi
              bn="আমরা কখনোই আপনার ব্যক্তিগত তথ্য তৃতীয় পক্ষের কাছে বিক্রি বা ভাড়া দিই না।"
              en="We never sell, rent, or trade your personal information to third parties."
            />
          </p>
        </DocsSection>

        <DocsSection
          number="03"
          titleBn="কুকিজ ও অ্যানালিটিক্স"
          titleEn="Cookies & Analytics"
        >
          <p>
            <Bi
              bn="সাইটের পারফরম্যান্স ও বিজ্ঞাপনের কার্যকারিতা পরিমাপের জন্য Google Analytics 4 (GA4), Google Tag Manager (GTM) অথবা Meta Pixel ব্যবহৃত হতে পারে। এসব ডেটা শুধুমাত্র সামগ্রিক পরিসংখ্যান ও সেবা উন্নয়নের কাজে ব্যবহৃত হয়।"
              en="We may use Google Analytics 4 (GA4), Google Tag Manager (GTM), or Meta Pixel to measure site performance and improve our service."
            />
          </p>
        </DocsSection>

        <DocsSection
          number="04"
          titleBn="যোগাযোগ ও তথ্য সংশোধন"
          titleEn="Data Requests & Contact"
        >
          <p>
            <Bi
              bn={
                <>
                  আপনার তথ্য সংশোধন বা মুছে ফেলার অনুরোধ জানাতে কল করুন:{' '}
                  <strong className="font-mono text-foreground">{s.support_phone}</strong> অথবা ইমেইল করুন:{' '}
                  <a
                    href={`mailto:${s.support_email || 'info@khandanifood.bd'}`}
                    className="font-mono font-semibold text-foreground underline underline-offset-4"
                  >
                    {s.support_email || 'info@khandanifood.bd'}
                  </a>
                  ।
                </>
              }
              en={
                <>
                  To request correction or deletion of your order data, call{' '}
                  <strong className="font-mono text-foreground">{s.support_phone}</strong> or email{' '}
                  <a
                    href={`mailto:${s.support_email || 'info@khandanifood.bd'}`}
                    className="font-mono font-semibold text-foreground underline underline-offset-4"
                  >
                    {s.support_email || 'info@khandanifood.bd'}
                  </a>
                  .
                </>
              }
            />
          </p>
        </DocsSection>
      </div>
    </article>
  );
}
