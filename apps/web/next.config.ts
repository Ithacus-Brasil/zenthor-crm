import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';

const clientSentryEnv: Record<string, string> = {};
const sentryEnvironment = process.env.SENTRY_ENVIRONMENT ?? process.env.APP_ENV;
if (sentryEnvironment) clientSentryEnv.SENTRY_ENVIRONMENT = sentryEnvironment;
if (process.env.SENTRY_RELEASE) {
  clientSentryEnv.SENTRY_RELEASE = process.env.SENTRY_RELEASE;
}

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: resolve(process.cwd(), '../..'),
  transpilePackages: ['@zenthor/core', '@zenthor/db'],
  env: clientSentryEnv,
  async redirects() {
    return [
      { source: '/meu-dia', destination: '/tarefas', permanent: true },
      { source: '/listas', destination: '/contatos/listas', permanent: true },
      { source: '/dashboard', destination: '/painel', permanent: true },
      { source: '/agente-ia', destination: '/ia', permanent: true },
      { source: '/configuracoes', destination: '/ajustes', permanent: true },
      {
        source: '/configuracoes/:path+',
        destination: '/ajustes/:path+',
        permanent: true,
      },
    ];
  },
  webpack(config) {
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
};

export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG ?? 'ithacus-brasil',
      project: process.env.SENTRY_PROJECT ?? 'crm-web',
      silent: true,
      telemetry: false,
    })
  : nextConfig;
