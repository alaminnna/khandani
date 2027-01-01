'use client';

import { usePathname } from 'next/navigation';
import type { Category, PublicSettings } from '@/lib/types';
import { useLangStore } from '@/stores/langStore';
import { useUserThemeStore } from '@/stores/themeStore';
import KilnWordmarkFooter, { type KilnLink } from '@/components/ui/kiln-wordmark-footer';

export function SiteFooter({
  settings,
  categories,
}: {
  settings: PublicSettings;
  categories: Category[];
}) {
  const pathname = usePathname();
  const lang = useLangStore((s) => s.lang);
  const isDark = useUserThemeStore((s) => s.theme === 'dark');
  const isEn = lang === 'en';

  // Hide footer on checkout (/order) and product pages (/products, /products/[slug])
  if (pathname === '/order' || pathname === '/products' || pathname.startsWith('/products/')) {
    return null;
  }

  const navigation: KilnLink[][] = [
    [
      { label: isEn ? 'Home' : 'হোম', href: '/' },
      { label: isEn ? 'Products' : 'সব পণ্য', href: '/products' },
      ...categories.slice(0, 1).map((c) => ({
        label: isEn ? c.name : c.name_bn,
        href: `/category/${c.slug}`,
      })),
      { label: isEn ? 'Track Order' : 'অর্ডার ট্র্যাক', href: '/track' },
    ],
    [
      { label: isEn ? 'About' : 'আমাদের সম্পর্কে', href: '/about' },
      {
        label: isEn ? 'Purity Guide' : 'খাঁটি তেল চেনার উপায়',
        href: '/guides/khati-sorisar-tel-chenar-upay',
      },
      { label: isEn ? 'Delivery' : 'ডেলিভারি ও রিটার্ন', href: '/delivery-return' },
      { label: isEn ? 'Contact' : 'যোগাযোগ', href: '/contact' },
    ],
  ];

  const supportEmail = settings.support_email || 'info@khandanifood.bd';
  const socials: KilnLink[][] = [
    [
      ...(settings.facebook
        ? [{ label: 'Facebook', href: settings.facebook }]
        : []),
      {
        label: isEn ? 'Call' : 'কল করুন',
        href: `tel:${settings.support_phone.replace(/\s/g, '')}`,
      },
    ],
  ];

  const legal: KilnLink[] = [
    { label: isEn ? 'Privacy' : 'প্রাইভেসি', href: '/privacy' },
    { label: isEn ? 'Terms' : 'শর্তাবলী', href: '/terms' },
    { label: isEn ? 'Delivery' : 'ডেলিভারি নীতি', href: '/delivery-return' },
  ];

  return (
    <div className="mt-auto">
      <KilnWordmarkFooter
        brand={isEn ? settings.site_name : settings.site_name_bn}
        wordmark="khandani"
        eyebrow={isEn ? 'Khandani Food · Dhaka' : 'আমাদের ঐতিহ্য ও বিশুদ্ধতা'}
        eyebrowFont={
          isEn
            ? '"Palm Coffee", cursive'
            : '"TB Mainak Hatekhori", var(--font-hind-siliguri), cursive'
        }
        motto={
          isEn
            ? ['Pure by', 'tradition']
            : ['খাঁটি স্বাদের', 'বিশ্বস্ত ঠিকানা']
        }
        mottoFont={
          isEn
            ? 'var(--font-baloo-da-2), sans-serif'
            : '"Kobiguru", var(--font-hind-siliguri), serif'
        }
        mottoUppercase={isEn}
        mottoUnderline
        address={[
          isEn ? 'Dhaka, Bangladesh' : settings.address_bn,
          `↳ ${settings.support_phone}`,
          supportEmail,
        ]}
        navigationTitle={isEn ? 'Navigation' : 'নেভিগেশন'}
        navigation={navigation}
        followTitle={isEn ? 'Connect' : 'যোগাযোগ'}
        socials={socials}
        year={2027}
        registry=""
        legal={legal}
        surface={isDark ? '#0D2218' : '#FBF6EC'}
        deep={isDark ? '#071710' : '#FBF6EC'}
        ink={isDark ? '#E3B341' : '#0B2E1F'}
        paper={isDark ? '#071710' : '#FBF6EC'}
        weight={0.96}
        defaultTile={1}
        className="border-t border-border"
      />
    </div>
  );
}
