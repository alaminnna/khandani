import type { Metadata } from 'next';
import Link from 'next/link';
import { DocsHeader } from '@/components/DocsPageShell';

export const runtime = 'edge';

export const metadata: Metadata = {
  title: 'শর্তাবলী (Terms & Conditions) | Khandani Food BD',
  description:
    'খানদানী ফুডের অর্ডার, মূল্য, ক্যাশ অন ডেলিভারি, বাতিলকরণ, রিটার্ন ও দায়বদ্ধতা সংক্রান্ত শর্তাবলী।',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14 space-y-10 font-bn">
      <DocsHeader
        eyebrowBn="আইনি তথ্য"
        eyebrowEn="Terms & Conditions"
        titleBn="শর্তাবলী"
        titleEn="Terms & Conditions"
        subtitleBn="অর্ডার করার আগে আমাদের সহজ ও স্বচ্ছ শর্তগুলো জেনে নিন।"
        subtitleEn="Please review our clear and transparent terms before placing an order."
      />

      <article className="space-y-8">
        <section className="space-y-2.5">
          <h2 className="text-xl font-bold text-foreground">১. মূল্য ও স্টক নির্ভুলতা</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ওয়েবসাইটে প্রদর্শিত সকল মূল্য বাংলাদেশি টাকায় (BDT)। কোনো প্রযুক্তিগত ত্রুটি বা ভুল মূল্য প্রদর্শিত হলে
            অর্ডার কনফার্ম করার আগে আমরা ফোনে আপনাকে জানিয়ে সঠিক মূল্য নিশ্চিত করার অথবা অর্ডার বাতিল করার অধিকার রাখি।
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-xl font-bold text-foreground">২. অর্ডার নিশ্চিতকরণ ও বাতিল</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            অর্ডার সাবমিট করার পর আমাদের টিম ফোন বা SMS-এর মাধ্যমে নিশ্চিত করে। কুরিয়ারে পাঠানোর আগে যেকোনো সময়
            +880 18 9631 5082 নম্বরে কল করে অর্ডার বাতিল বা পরিবর্তন করতে পারবেন।
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-xl font-bold text-foreground">৩. ডেলিভারি সময় ও ওজন-ভিত্তিক চার্জ</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ডেলিভারি সময় অর্ডার নিশ্চিতকরণের পর থেকে আনুমানিক হিসাব (ঢাকার ভিতরে ২৪ ঘণ্টা, ঢাকার পাশের এলাকায় ২৪–৪৮ ঘণ্টা,
            ঢাকার বাইরে ৪৮–৭২ ঘণ্টা)। চার্জ পণ্যের ওজন ও এলাকা অনুযায়ী স্বয়ংক্রিয়ভাবে হিসাব হয়। বিস্তারিত জানতে{' '}
            <Link prefetch={false} href="/delivery-return" className="font-semibold underline text-foreground">
              ডেলিভারি ও রিটার্ন নীতি
            </Link>{' '}
            দেখুন।
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-xl font-bold text-foreground">৪. রিটার্ন ও রিপ্লেসমেন্ট</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            পণ্য হাতে পেয়ে ডেলিভারি ম্যানের সামনেই চেক করুন। লিক, ভাঙা বা ভুল পণ্য হলে সাথে সাথে রিটার্ন করলে কোনো
            ডেলিভারি চার্জ লাগবে না অথবা ২৪ ঘণ্টার মধ্যে ফ্রি রিপ্লেসমেন্ট দেওয়া হবে।
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-xl font-bold text-foreground">৫. দায়বদ্ধতা ও যোগাযোগ</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            প্রাকৃতিক দুর্যোগ, হরতাল বা কুরিয়ার বিলম্বের মতো অনিয়ন্ত্রিত কারণে ডেলিভারি সময় কিছুটা পরিবর্তিত হতে পারে।
            যেকোনো প্রয়োজনে সকাল ৯টা–রাত ৯টার মধ্যে কল করুন:{' '}
            <a href="tel:+8801896315082" className="font-mono font-semibold text-foreground hover:underline">
              +880 18 9631 5082
            </a>{' '}
            অথবা ইমেইল করুন:{' '}
            <a href="mailto:info@khandanifood.bd" className="font-mono font-semibold text-foreground hover:underline">
              info@khandanifood.bd
            </a>
            ।
          </p>
        </section>
      </article>
    </div>
  );
}
