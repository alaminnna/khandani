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
      default: settings.seo_title_bn,
      template: `%s | ${settings.site_name}`,
    },
    description: settings.seo_description_bn,
    keywords: [
      'khandani food',
      'khandani foods',
      'khandanifood',
      'khandanifoods',
      'khandanifood.bd',
      'খানদানী ফুড',
      'খানদানী ফুডস',
      'খানদানী সরিষার তেল',
      'সরিষার তেল',
      'খাঁটি সরিষার তেল',
      'খাঁটি সরিষার তেল দাম',
      'ঘানি ভাঙা সরিষার তেল',
      'ঘানি ভাঙা সরিষার তেল ঢাকা',
      'sorisar tel',
      'khati sorisar tel',
      'ghani bhanga sorisar tel',
      'sorishar tel dam',
      'pure mustard oil bangladesh',
      'cold pressed mustard oil price in Bangladesh',
      'cash on delivery mustard oil BD',
    ],
    openGraph: {
      type: 'website',
      url: baseUrl,
      locale: 'bn_BD',
      siteName: settings.site_name,
      images: [
        {
          url: '/images/og-khandani.jpg',
          width: 1200,
          height: 630,
          alt: 'Khandani Food — Pure Cold-Pressed Mustard Oil Bangladesh',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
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

  const orgSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: settings.site_name,
    alternateName: [
      'Khandani Food',
      'Khandani Foods',
      'KhandaniFood',
      'KhandaniFoods',
      'খানদানী ফুড',
      'খানদানী ফুডস',
      'khandanifood.bd',
    ],
    url: settings.canonical_domain,
    logo: settings.logo.startsWith('http')
      ? settings.logo
      : `${settings.canonical_domain}${settings.logo.startsWith('/') ? '' : '/'}${settings.logo}`,
    telephone: settings.support_phone,
    areaServed: 'BD',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Dhaka',
      addressCountry: 'BD',
    },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: settings.support_phone,
      contactType: 'customer service',
      areaServed: 'BD',
      availableLanguage: ['bn', 'en'],
    },
    sameAs: [settings.facebook].filter(Boolean),
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: settings.site_name,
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
