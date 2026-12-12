import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';

const clientSentryEnv: Record<string, string> = {};
const sentryEnvironment = process.env.SENTRY_ENVIRONMENT ?? process.env.APP_ENV;
if (sentryEnvironment) clientSentryEnv.SENTRY_ENVIRONMENT = sentryEnvironment;
if (process.env.SENTRY_RELEASE) {
  clientSentryEnv.SENTRY_RELEASE = process.env.SENTRY_RELEASE;
}

const nextConfig: NextConfig = {
  transpilePackages: ['@zenthor/core', '@zenthor/db'],
  env: clientSentryEnv,
};

export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG ?? 'ithacus-brasil',
      project: process.env.SENTRY_PROJECT ?? 'crm-web',
      silent: true,
      telemetry: false,
    })
  : nextConfig;
