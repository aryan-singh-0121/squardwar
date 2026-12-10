import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Squad War — Free Fire Custom Tournaments',
    short_name: 'Squad War',
    description: 'Free Fire Custom Tournaments — Compete. Dominate. Independent Free Fire custom tournament platform.',
    start_url: '/en/login?next=/en',
    display: 'standalone',
    background_color: '#08090F',
    theme_color: '#00D2FF',
    orientation: 'any',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
