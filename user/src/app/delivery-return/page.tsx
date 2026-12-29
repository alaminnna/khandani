import type { Metadata } from 'next';
import { getPublicSettings } from '@/lib/api-server';
import { formatBdt } from '@/lib/utils';
import { Bi, DocsHeader, DocsSection } from '@/components/DocsPageShell';

export const metadata: Metadata = {
  title: 'ডেলিভারি ও রিটার্ন নীতি (Delivery & Return)',
  description: 'ঢাকার ভিতরে ও বাইরে ডেলিভারি চার্জ, ওজন ভিত্তিক স্ল্যাব, ক্যাশ অন ডেলিভারি ও সহজ রিটার্ন নীতিমালা।',
  alternates: { canonical: '/delivery-return' },
};

export default async function DeliveryReturnPage() {
  const s = await getPublicSettings();

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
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
          <p className="text-2xl font-bold tabular-nums text-foreground">৳95</p>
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
                bn={`${formatBdt(s.free_delivery_threshold_bdt)} বা তার বেশি অর্ডারে ফ্রি ডেলিভারি প্রযোজ্য।`}
                en={`Free delivery applies on orders of ${formatBdt(s.free_delivery_threshold_bdt)} or more.`}
              />
            </p>
          )}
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
                    <strong className="font-mono text-foreground">{s.support_phone}</strong> নম্বরে কল করে জানান — আমরা বিনামূল্যে পরিবর্তন করে দেব।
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
      </div>
    </article>
  );
}
