import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'cdn.khandanifood.bd' },
      { protocol: 'https', hostname: 'admin.khandanifood.com' },
      { protocol: 'https', hostname: 'api.khandanifood.com' },
      { protocol: 'https', hostname: 'khandani.onrender.com' },
      { protocol: 'https', hostname: '**.r2.dev' },
    ],
  },
  async redirects() {
    return [
      { source: '/checkout', destination: '/order', permanent: true },
      { source: '/policy', destination: '/delivery-return', permanent: true },
    ];
  },
};

export default nextConfig;
