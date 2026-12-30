import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Khandani Food — খাঁটি ঘানি ভাঙা সরিষার তেল',
    short_name: 'Khandani Food',
    description:
      'Pure cold-pressed wooden-ghani mustard oil with natural pungency (ঝাঁজ) and nationwide Cash on Delivery in Bangladesh.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FBF6EC',
    theme_color: '#0B2E1F',
    icons: [
      {
        src: '/images/khandani-logo.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
