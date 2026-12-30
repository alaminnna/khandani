import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'অর্ডার ট্র্যাক করুন (Track Order)',
  description: 'অর্ডার নম্বর অথবা মোবাইল নম্বর দিয়ে খানদানী ফুডসের অর্ডারের লাইভ অবস্থা জানুন।',
  robots: { index: false, follow: true },
};

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
