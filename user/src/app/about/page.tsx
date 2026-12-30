import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Bi, DocsHeader, DocsSection } from '@/components/DocsPageShell';

export const metadata: Metadata = {
  title: 'আমাদের সম্পর্কে (About Us) — খানদানী ফুডস',
  description: 'খানদানী ফুডস — ঐতিহ্যবাহী ঘানি ভাঙা খাঁটি সরিষার তেলের বিশ্বস্ত বাংলাদেশি ব্র্যান্ড।',
  keywords: [
    'খানদানী ফুডস',
    'Khandani Foods Bangladesh',
    'about Khandani Foods',
    'খাঁটি সরিষার তেল বাংলাদেশ',
  ],
  alternates: { canonical: '/about' },
  openGraph: {
    url: '/about',
    title: 'আমাদের সম্পর্কে — খানদানী ফুডস',
    description: 'ভেজালমুক্ত ঘানি ভাঙা খাঁটি সরিষার তেল — ঢাকা থেকে সারা বাংলাদেশে।',
  },
};

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
      <DocsHeader
        eyebrowBn="আমাদের গল্প ও ঐতিহ্য"
        eyebrowEn="Our Story & Heritage"
        titleBn="আমাদের সম্পর্কে"
        titleEn="About Khandani Foods"
        subtitleBn="খানদানী ফুডস তৈরি হয়েছে সেই সব পরিবারের জন্য যারা খাঁটি, ভেজালমুক্ত এবং আসল দেশি স্বাদকে সবার আগে গুরুত্ব দেন।"
        subtitleEn="Khandani Foods is built for families who value pure, unadulterated, and authentic Bangladeshi taste above everything else."
      />

      <div className="relative aspect-[16/9] overflow-hidden rounded-3xl border border-border bg-muted">
        <Image
          src="/images/202610071110_story-field.png"
          alt="Golden mustard field in Bangladesh"
          fill
          priority
          sizes="(max-width: 767px) 100vw, 896px"
          className="object-cover"
        />
      </div>

      <div className="space-y-5">
        <DocsSection
          number="01"
          titleBn="আমাদের লক্ষ্য"
          titleEn="Our Mission"
        >
          <p>
            <Bi
              bn="বাজারে আজকাল খাঁটি খাবার খুঁজে পাওয়া কঠিন। ভেজাল, কৃত্রিম রঙ ও কেমিক্যালের ভিড়ে আমরা চাই আপনার পরিবারের রান্নাঘরে পৌঁছাক নির্ভেজাল ও বিশ্বস্ত খাদ্যপণ্য — ঠিক যেমনটা আমাদের দাদা-নানাদের সময়ে পাওয়া যেত।"
              en="Finding truly pure food today is harder than ever. Amid adulteration, artificial colors, and chemical additives, we want every kitchen to receive honest, trustworthy staples — just like our grandparents knew."
            />
          </p>
        </DocsSection>

        <DocsSection
          number="02"
          titleBn="আমাদের পণ্যসমূহ"
          titleEn="What We Offer"
        >
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-foreground">
                <Bi bn="খানদানী সরিষার তেল (1L / 2L / 5L):" en="Khandani Mustard Oil (1L / 2L / 5L):" />
              </strong>{' '}
              <Bi
                bn="ঐতিহ্যবাহী কাঠের ঘানিতে ঠান্ডা চাপে ভাঙা, ১০০% কেমিক্যালমুক্ত এবং প্রাকৃতিক ঝাঁজ ও ঘ্রাণ অটুট থাকে।"
                en="Traditionally cold-pressed in a wooden ghani, 100% chemical-free, preserving the signature natural aroma and pungency."
              />
            </li>
          </ul>
        </DocsSection>

        <DocsSection
          number="03"
          titleBn="সহজ অর্ডার ও ক্যাশ অন ডেলিভারি"
          titleEn="Simple Ordering & Cash on Delivery"
        >
          <p>
            <Bi
              bn="অর্ডার করতে কোনো অ্যাকাউন্ট খোলার ঝামেলা নেই। মাত্র ১ মিনিটে নাম, মোবাইল নম্বর ও ঠিকানা দিয়ে অর্ডার করুন — পণ্য হাতে পেয়ে দেখে টাকা পরিশোধ করুন।"
              en="No account creation required. Order in under a minute with just your name, phone number, and address — inspect the parcel and pay on delivery."
            />
          </p>
          <p className="text-sm text-muted-foreground">
            <Bi
              bn={
                <>
                  যেকোনো তথ্যের জন্য ইমেইল করুন:{' '}
                  <a
                    href="mailto:info@khandanifood.bd"
                    className="font-mono font-semibold text-foreground underline underline-offset-4"
                  >
                    info@khandanifood.bd
                  </a>
                </>
              }
              en={
                <>
                  For any inquiry, email us at{' '}
                  <a
                    href="mailto:info@khandanifood.bd"
                    className="font-mono font-semibold text-foreground underline underline-offset-4"
                  >
                    info@khandanifood.bd
                  </a>
                </>
              }
            />
          </p>
          <div className="pt-2">
            <Link prefetch={false}
              href="/products"
              className="inline-flex h-11 items-center rounded-xl bg-[#0B2E1F] px-6 text-sm font-semibold text-[#FBF6EC] hover:bg-[#143d2c] transition-colors"
            >
              <Bi bn="পণ্যসমূহ দেখুন" en="Browse Products" />
            </Link>
          </div>
        </DocsSection>
      </div>
    </article>
  );
}
