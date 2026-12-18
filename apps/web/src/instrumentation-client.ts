import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './sentry-options';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) Sentry.init(sentryOptions(dsn));
