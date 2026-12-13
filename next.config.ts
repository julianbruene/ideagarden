import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Pin the project root: a stray package-lock.json in the home folder made
  // Turbopack pick C:\Users\PC as root (broken fonts, missed file changes).
  turbopack: {
    root: __dirname,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
}

export default nextConfig
