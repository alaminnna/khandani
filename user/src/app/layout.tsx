import type { Metadata, Viewport } from 'next';
import { Baloo_Da_2, Hind_Siliguri, Space_Mono } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';
import { getCategories, getPublicSettings } from '@/lib/api-server';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { BottomNav } from '@/components/BottomNav';
import { AnalyticsScripts } from '@/components/AnalyticsScripts';
import { ConsentBanner } from '@/components/ConsentBanner';
import { JsonLd } from '@/components/JsonLd';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B2E1F',
};

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hind-siliguri',
  display: 'swap',
});

const balooDa2 = Baloo_Da_2({
  subsets: ['bengali', 'latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-baloo-da-2',
  display: 'swap',
});

const spaceMono = Space_Mono({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-space-mono',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicSettings();
  const baseUrl = settings.canonical_domain;
  return {
    metadataBase: new URL(baseUrl),
    title: {
      default: 'Khandani Food BD | খানদানী ফুড — খাঁটি ঘানি সরিষার তেল',
      template: `%s | Khandani Food BD`,
    },
    description:
      'Khandani Food BD (khandanifood.bd) — খানদানী ফুড। ঐতিহ্যবাহী কাঠের ঘানিতে ভাঙা খাঁটি সরিষার তেল (1L/2L/5L), আসল ঝাঁজ ও ঘ্রাণ, সারা দেশে ক্যাশ অন ডেলিভারি।',
    keywords: [
      'khandanifood',
      'khandani food',
      'khandani food bd',
      'khandanifood bd',
      'khandanifood.bd',
      'খানদানী ফুড',
      'খানদানী ফুড বিডি',
      'খানদানী সরিষার তেল',
      'সরিষার তেল',
      'খাঁটি সরিষার তেল',
      'খাঁটি সরিষার তেল দাম',
      'ঘানি ভাঙা সরিষার তেল',
      'sorisar tel',
      'khati sorisar tel',
      'ghani bhanga sorisar tel',
      'pure mustard oil bangladesh',
      'cold pressed mustard oil price in Bangladesh',
    ],
    openGraph: {
      type: 'website',
      url: baseUrl,
      locale: 'bn_BD',
      siteName: 'Khandani Food BD',
      title: 'Khandani Food BD | খানদানী ফুড — খাঁটি ঘানি সরিষার তেল',
      description:
        'Khandani Food BD (khandanifood.bd) — খানদানী ফুড। ঐতিহ্যবাহী কাঠের ঘানিতে ভাঙা খাঁটি সরিষার তেল (1L/2L/5L), সারা দেশে ক্যাশ অন ডেলিভারি।',
      images: [
        {
          url: '/images/og-khandani.jpg',
          width: 1200,
          height: 630,
          alt: 'Khandani Food BD — খানদানী ফুড | Pure Cold-Pressed Mustard Oil Bangladesh',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@khandanifood',
      creator: '@khandanifood',
      title: 'Khandani Food BD | খানদানী ফুড — খাঁটি ঘানি সরিষার তেল',
      description:
        'Khandani Food BD (khandanifood.bd) — খাঁটি ঘানি ভাঙা সরিষার তেল (1L/2L/5L), সারা দেশে ক্যাশ অন ডেলিভারি।',
      images: ['/images/og-khandani.jpg'],
    },
    icons: {
      icon: [
        { url: '/favicon.svg', type: 'image/svg+xml' },
        { url: '/favicon.ico', sizes: 'any' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
    verification: settings.gsc_verification
      ? { google: settings.gsc_verification }
      : undefined,
    alternates: {
      canonical: '/',
      languages: {
        bn: '/',
        en: '/?lang=en',
        'x-default': '/',
      },
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories] = await Promise.all([
    getPublicSettings(),
    getCategories(),
  ]);

  const logoUrl = settings.logo.startsWith('http')
    ? settings.logo
    : `${settings.canonical_domain}${settings.logo.startsWith('/') ? '' : '/'}${settings.logo}`;

  const brandAliases = [
    'Khandani Food',
    'Khandani Food BD',
    'khandanifood',
    'khandanifood bd',
    'খানদানী ফুড',
    'khandanifood.bd',
  ];

  const supportEmail = settings.support_email || 'info@khandanifood.bd';

  const orgSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Khandani Food',
    alternateName: brandAliases,
    url: settings.canonical_domain,
    logo: logoUrl,
    email: supportEmail,
    telephone: settings.support_phone,
    areaServed: 'BD',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Dhaka',
      addressCountry: 'BD',
    },
    contactPoint: {
      '@type': 'ContactPoint',
      email: supportEmail,
      telephone: settings.support_phone,
      contactType: 'customer service',
      areaServed: 'BD',
      availableLanguage: ['bn', 'en'],
    },
    sameAs: [settings.facebook].filter(Boolean),
  };

  const storeSchema = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: 'Khandani Food BD',
    alternateName: brandAliases,
    description:
      'Khandani Food BD (khandanifood.bd) — traditional cold-pressed pure mustard oil (1L, 2L, 5L) delivered nationwide in Bangladesh with Cash on Delivery.',
    url: settings.canonical_domain,
    image: `${settings.canonical_domain}/images/og-khandani.jpg`,
    logo: logoUrl,
    email: supportEmail,
    telephone: settings.support_phone,
    currenciesAccepted: 'BDT',
    paymentAccepted: 'Cash on Delivery',
    areaServed: 'BD',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Dhaka',
      addressCountry: 'BD',
    },
    sameAs: [settings.facebook].filter(Boolean),
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Khandani Food BD',
    alternateName: ['Khandani Food', 'khandanifood', 'খানদানী ফুড'],
    url: settings.canonical_domain,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${settings.canonical_domain}/products?search={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <html
      lang="bn"
      suppressHydrationWarning
      className={`${hindSiliguri.variable} ${balooDa2.variable} ${spaceMono.variable}`}
    >
      <head>
        <style
          dangerouslySetInnerHTML={{
            __html: `html,body{background-color:#FBF6EC;color:#0B2E1F;}html.dark,html.dark body{background-color:#071710;color:#F4F0E6;}`,
          }}
        />
        <link
          rel="preload"
          as="image"
          href="/images/hero-1.webp"
          type="image/webp"
          fetchPriority="high"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=document.documentElement,r=localStorage.getItem('kf_user_theme_v1'),t=null;if(r){var p=JSON.parse(r);t=p&&p.state&&p.state.theme;}if(t!=='dark'&&t!=='light'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}if(t==='dark'){d.classList.add('dark');d.style.colorScheme='dark';}else{d.classList.remove('dark');d.style.colorScheme='light';}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="flex min-h-[100svh] flex-col">
        <JsonLd data={orgSchema} />
        <JsonLd data={storeSchema} />
        <JsonLd data={websiteSchema} />
        <AnalyticsScripts settings={settings} />
        {settings.maintenance_mode ? (
          <main className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center space-y-4">
            <img
              src={settings.logo}
              alt={settings.site_name}
              width={64}
              height={64}
              className="h-16 w-16 rounded-full border border-border bg-white object-contain p-1"
            />
            <h1 className="font-bn text-2xl sm:text-3xl font-bold text-foreground">
              {settings.maintenance_message_bn || 'ওয়েবসাইট সাময়িকভাবে রক্ষণাবেক্ষণে আছে'}
            </h1>
            <p className="max-w-md font-bn text-sm text-muted-foreground">
              {settings.maintenance_message_en ||
                'We are performing quick maintenance. Please call us directly to place an order.'}
            </p>
            <a
              href={`tel:${settings.support_phone.replace(/\s/g, '')}`}
              className="inline-flex h-11 items-center rounded-xl bg-[#0B2E1F] px-6 font-mono text-sm font-semibold text-[#E3B341]"
            >
              {settings.support_phone}
            </a>
          </main>
        ) : (
          <>
            <SiteHeader settings={settings} categories={categories} />
            <main className="flex-1">{children}</main>
            <SiteFooter settings={settings} categories={categories} />
            <BottomNav
              supportPhone={settings.support_phone}
              callButtonEnabled={settings.call_button_enabled ?? true}
            />
            <ConsentBanner />
          </>
        )}
        <Toaster position="top-right" richColors />
      </body>
    </html>
  );
}
