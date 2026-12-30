import type { Metadata } from 'next';
import { getPublicSettings } from '@/lib/api-server';
import { formatBdt } from '@/lib/utils';
import { Bi, DocsHeader, DocsSection } from '@/components/DocsPageShell';
import { JsonLd } from '@/components/JsonLd';

export const metadata: Metadata = {
  title: 'ডেলিভারি চার্জ, COD ও রিটার্ন নীতি (Delivery & Return)',
  description:
    'ঢাকার ভিতরে ৳70, সাব-আর্ব ৳115 ও ঢাকার বাইরে ৳125 থেকে ওজন-ভিত্তিক ডেলিভারি চার্জ, ৳3,000+ অর্ডারে ফ্রি ডেলিভারি (৫ কেজি পর্যন্ত), ক্যাশ অন ডেলিভারি ও সহজ রিটার্ন নীতিমালা।',
  keywords: [
    'ডেলিভারি চার্জ বাংলাদেশ',
    'ক্যাশ অন ডেলিভারি ঢাকা',
    'Khandani Foods delivery charge',
    'cash on delivery mustard oil BD',
  ],
  alternates: { canonical: '/delivery-return' },
  openGraph: {
    url: '/delivery-return',
    title: 'ডেলিভারি ও রিটার্ন নীতি — Khandani Food BD',
    description:
      'ঢাকা থেকে সারা বাংলাদেশে ওজন-ভিত্তিক স্বচ্ছ ডেলিভারি চার্জ ও ক্যাশ অন ডেলিভারি।',
  },
};

export default async function DeliveryReturnPage() {
  const s = await getPublicSettings();

  const faqs = [
    {
      qBn: 'ঢাকার ভিতরে ও বাইরে ডেলিভারি চার্জ কত?',
      qEn: 'How much is the delivery charge inside and outside Dhaka?',
      aBn: '০.৫ কেজি পর্যন্ত ঢাকার ভিতরে ৳70, ঢাকা সাব-আর্বে (সাভার/কেরানীগঞ্জ/গাজীপুর/নারায়ণগঞ্জ) ৳115 এবং ঢাকার বাইরে ৳125। ওজন অনুযায়ী স্বচ্ছ স্ল্যাব চার্জ প্রযোজ্য।',
      aEn: 'Up to 0.5kg is ৳70 inside Dhaka City, ৳115 in Dhaka Suburbs (Savar, Keraniganj, Gazipur, Narayanganj), and ৳125 outside Dhaka. Higher weights follow transparent slab rates.',
    },
    {
      qBn: 'ফ্রি ডেলিভারি কীভাবে পাবো?',
      qEn: 'How do I get free delivery?',
      aBn: '৳3,000 বা তার বেশি অর্ডারে ৫ কেজি ওজন পর্যন্ত ডেলিভারি সম্পূর্ণ ফ্রি। ৫ কেজির বেশি হলে অতিরিক্ত প্রতি কেজিতে ৳25 প্রযোজ্য।',
      aEn: 'Orders of ৳3,000 or more qualify for free delivery up to 5kg. Weight above 5kg is charged at ৳25 per extra kg.',
    },
    {
      qBn: 'ক্যাশ অন ডেলিভারি (COD) কি সারা দেশে আছে?',
      qEn: 'Is Cash on Delivery available nationwide?',
      aBn: 'হ্যাঁ, বাংলাদেশের প্রতিটি জেলায় ক্যাশ অন ডেলিভারি রয়েছে। ডেলিভারি ম্যানের সামনে পণ্য হাতে পেয়ে দেখে টাকা দিন।',
      aEn: 'Yes, Cash on Delivery is available in every district across Bangladesh. Inspect the parcel upon arrival and pay the rider.',
    },
    {
      qBn: 'অর্ডার পেতে কতদিন সময় লাগে?',
      qEn: 'How long does delivery take?',
      aBn: 'ঢাকার ভিতরে ২৪ ঘণ্টা, ঢাকা সাব-আর্বে ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টার মধ্যে ডেলিভারি সম্পন্ন হয়।',
      aEn: 'Inside Dhaka City takes ~24 hours, Dhaka Suburbs 24–48 hours, and outside Dhaka 48–72 hours.',
    },
  ];

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.qBn,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.aBn,
      },
    })),
  };

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
      <JsonLd data={faqSchema} />
      <DocsHeader
        eyebrowBn="ডেলিভারি ও রিটার্ন নীতিমালা"
        eyebrowEn="Shipping & Return Policy"
        titleBn="ডেলিভারি ও রিটার্ন নীতি"
        titleEn="Delivery & Return Policy"
        subtitleBn="ঢাকা থেকে সারা বাংলাদেশে নির্ভরযোগ্য কুরিয়ারের মাধ্যমে আপনার দোরগোড়ায় দ্রুত ও নিরাপদ ডেলিভারি।"
        subtitleEn="Fast, reliable home delivery from Dhaka to every district across Bangladesh via trusted couriers."
      />

      {/* Base Rate Highlights */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-5 space-y-1">
          <p className="font-bn text-xs font-semibold text-muted-foreground">
            <Bi bn="ঢাকার ভিতরে (০.৫ কেজি পর্যন্ত)" en="Inside Dhaka (up to 0.5kg)" />
          </p>
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {formatBdt(s.delivery_charge_inside_dhaka_bdt)}
          </p>
          <p className="font-bn text-xs text-muted-foreground">
            <Bi bn="আনুমানিক সময়: ২৪ ঘণ্টা" en="Est. delivery: 24 hours" />
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-1">
          <p className="font-bn text-xs font-semibold text-muted-foreground">
            <Bi bn="ঢাকা সাব-আর্ব (সাভার/গাজীপুর/নারায়ণগঞ্জ)" en="Dhaka Suburb (Savar/Gazipur/N.ganj)" />
          </p>
          <p className="text-2xl font-bold tabular-nums text-foreground">৳115</p>
          <p className="font-bn text-xs text-muted-foreground">
            <Bi bn="আনুমানিক সময়: ২৪–৪৮ ঘণ্টা" en="Est. delivery: 24–48 hours" />
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-1">
          <p className="font-bn text-xs font-semibold text-muted-foreground">
            <Bi bn="ঢাকার বাইরে (সারা বাংলাদেশ)" en="Outside Dhaka (Nationwide)" />
          </p>
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {formatBdt(s.delivery_charge_outside_dhaka_bdt)}
          </p>
          <p className="font-bn text-xs text-muted-foreground">
            <Bi bn="আনুমানিক সময়: ৪৮–৭২ ঘণ্টা" en="Est. delivery: 48–72 hours" />
          </p>
        </div>
      </div>

      <div className="space-y-5">
        <DocsSection
          number="01"
          titleBn="ওজন ভিত্তিক ডেলিভারি চার্জ"
          titleEn="Weight-Based Delivery Calculation"
        >
          <p>
            <Bi
              bn="অর্ডারের চার্জ স্বয়ংক্রিয়ভাবে আপনার এলাকা ও পণ্যের মোট ওজন (প্যাকেজিং সহ ০.১ কেজি) অনুযায়ী হিসাব করা হয়। অর্ডার পেজে এলাকা সিলেক্ট করলেই সঠিক চার্জ দেখাবে — কোনো গোপন ফি নেই।"
              en="Delivery fees are automatically calculated based on your zone and total parcel weight (including 0.1kg protective packaging). Select your area on the order page to see the exact charge upfront."
            />
          </p>
          {s.free_delivery_threshold_bdt > 0 && (
            <p className="rounded-xl border border-[#D9A441]/40 bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground">
              <Bi
                bn={`${formatBdt(s.free_delivery_threshold_bdt)} বা তার বেশি অর্ডারে ৫ কেজি পর্যন্ত ফ্রি ডেলিভারি (৫ কেজির উপরে অতিরিক্ত প্রতি কেজি ৳25)।`}
                en={`Free delivery applies on orders of ${formatBdt(s.free_delivery_threshold_bdt)}+ up to 5kg (৳25/kg beyond 5kg).`}
              />
            </p>
          )}
          <div className="mt-3 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-muted/60 text-left">
                <tr>
                  <th className="px-3 py-2 font-semibold"><Bi bn="ওজন স্ল্যাব" en="Weight Slab" /></th>
                  <th className="px-3 py-2 font-semibold"><Bi bn="ঢাকার ভিতরে" en="Inside Dhaka" /></th>
                  <th className="px-3 py-2 font-semibold"><Bi bn="সাব-আর্ব" en="Suburb" /></th>
                  <th className="px-3 py-2 font-semibold"><Bi bn="ঢাকার বাইরে" en="Outside Dhaka" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                <tr><td className="px-3 py-2">0.5 kg</td><td className="px-3 py-2">৳70</td><td className="px-3 py-2">৳115</td><td className="px-3 py-2">৳125</td></tr>
                <tr><td className="px-3 py-2">1 kg</td><td className="px-3 py-2">৳85</td><td className="px-3 py-2">৳115</td><td className="px-3 py-2">৳145</td></tr>
                <tr><td className="px-3 py-2">2 kg</td><td className="px-3 py-2">৳105</td><td className="px-3 py-2">৳135</td><td className="px-3 py-2">৳165</td></tr>
                <tr><td className="px-3 py-2">3 kg</td><td className="px-3 py-2">৳125</td><td className="px-3 py-2">৳155</td><td className="px-3 py-2">৳185</td></tr>
                <tr><td className="px-3 py-2">5 kg</td><td className="px-3 py-2">৳170</td><td className="px-3 py-2">৳200</td><td className="px-3 py-2">৳230</td></tr>
                <tr><td className="px-3 py-2"><Bi bn="অতিরিক্ত প্রতি কেজি" en="Extra / kg" /></td><td className="px-3 py-2">+৳25</td><td className="px-3 py-2">+৳25</td><td className="px-3 py-2">+৳25</td></tr>
              </tbody>
            </table>
          </div>
        </DocsSection>

        <DocsSection
          number="02"
          titleBn="ক্যাশ অন ডেলিভারি (COD)"
          titleEn="Cash on Delivery (COD)"
        >
          <p>
            <Bi
              bn="আমাদের সকল পণ্যে ক্যাশ অন ডেলিভারি সুবিধা রয়েছে। ডেলিভারি ম্যানের সামনে পণ্যটি হাতে পেয়ে দেখে নিন, তারপর সম্পূর্ণ টাকা পরিশোধ করুন।"
              en="Cash on Delivery is available nationwide. Inspect your parcel in front of the delivery rider and pay upon receipt."
            />
          </p>
        </DocsSection>

        <DocsSection
          number="03"
          titleBn="রিটার্ন ও পরিবর্তন নীতি"
          titleEn="Return & Replacement Policy"
        >
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <Bi
                bn="ডেলিভারির সময় পণ্যের বোতল/প্যাকেট ক্ষতিগ্রস্ত হলে অথবা ভুল পণ্য গেলে তাৎক্ষণিক ডেলিভারি ম্যানের কাছে ফেরত দিন।"
                en="If a bottle/package arrives damaged or you receive the wrong item, return it directly to the delivery rider."
              />
            </li>
            <li>
              <Bi
                bn={
                  <>
                    পণ্য গ্রহণের পর কোনো সমস্যা থাকলে ২৪ ঘণ্টার মধ্যে{' '}
                    <strong className="font-mono text-foreground">{s.support_phone}</strong> নম্বরে কল করুন বা{' '}
                    <a
                      href={`mailto:${s.support_email || 'info@khandanifood.bd'}`}
                      className="font-mono font-semibold text-foreground underline"
                    >
                      {s.support_email || 'info@khandanifood.bd'}
                    </a>{' '}
                    ইমেইলে জানান — আমরা বিনামূল্যে পরিবর্তন করে দেব।
                  </>
                }
                en={
                  <>
                    If you discover an issue after receiving the parcel, call{' '}
                    <strong className="font-mono text-foreground">{s.support_phone}</strong> within 24 hours — we will replace it free of charge.
                  </>
                }
              />
            </li>
            <li>
              <Bi
                bn="ব্যবহৃত বা খোলা খাদ্যপণ্য (মানসম্মত ত্রুটি ছাড়া) রিটার্নযোগ্য নয়।"
                en="Opened or partially consumed food items are not eligible for return unless there is a verified quality defect."
              />
            </li>
          </ul>
        </DocsSection>

        <DocsSection
          number="04"
          titleBn="অর্ডার কনফার্মেশন ও বাতিল"
          titleEn="Order Confirmation & Cancellation"
        >
          <p>
            <Bi
              bn="অর্ডার সাবমিট করার পর আমাদের টিম কল করে আপনার ঠিকানা ও অর্ডার নিশ্চিত করবে। কুরিয়ারে হস্তান্তরের আগে যেকোনো সময় কল করে অর্ডার পরিবর্তন বা বাতিল করা যাবে।"
              en="After placing an order, our team calls to confirm your address and details. Orders may be modified or cancelled anytime before handover to the courier."
            />
          </p>
        </DocsSection>

        <DocsSection
          number="05"
          titleBn="সাধারণ জিজ্ঞাসা (FAQ)"
          titleEn="Frequently Asked Questions"
        >
          <div className="space-y-4">
            {faqs.map((f) => (
              <div key={f.qEn} className="rounded-xl border border-border bg-card/60 p-4 space-y-1">
                <h3 className="text-sm font-bold text-foreground">
                  <Bi bn={f.qBn} en={f.qEn} />
                </h3>
                <p className="text-sm text-muted-foreground">
                  <Bi bn={f.aBn} en={f.aEn} />
                </p>
              </div>
            ))}
          </div>
        </DocsSection>
      </div>
    </article>
  );
}
