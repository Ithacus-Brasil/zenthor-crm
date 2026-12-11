import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@zenthor/core', '@zenthor/db'],
};

export default nextConfig;
