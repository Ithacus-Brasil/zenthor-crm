import { describe, expect, it } from 'vitest';
import { scrubSentryBreadcrumb, scrubSentryEvent } from '../src/index.js';

describe('Sentry scrubbing', () => {
  it('redacts Brazilian phone patterns, WhatsApp JIDs, and emails', () => {
    const event = scrubSentryEvent({
      message:
        '+55 62 99999-8888; 5562999998888; (62) 99999-8888; 123456789012345@lid; maria@example.com',
    });

    expect(event).toEqual({
      message: '[phone]; [phone]; [phone]; [jid]; [email]',
    });
  });

  it('filters nested sensitive keys and preserves UUIDs', () => {
    const event = scrubSentryEvent({
      extra: {
        profile: {
          pushName: 'Maria Teste',
          phoneE164: '+55 62 99999-8888',
          message_body: 'quero a scooter',
        },
        messageId: 'f7300000-0000-4000-8000-000000000201',
      },
      contexts: {
        contact: {
          full_name: 'Maria Teste',
          phone_e164: '5562999998888',
        },
      },
      tags: {
        jid: '5562999998888@s.whatsapp.net',
      },
    });

    expect(event).toEqual({
      extra: {
        profile: {
          pushName: '[Filtered]',
          phoneE164: '[Filtered]',
          message_body: '[Filtered]',
        },
        messageId: 'f7300000-0000-4000-8000-000000000201',
      },
      contexts: {
        contact: {
          full_name: '[Filtered]',
          phone_e164: '[Filtered]',
        },
      },
      tags: {
        jid: '[Filtered]',
      },
    });
  });

  it('keeps only the user id and removes sensitive request fields', () => {
    const event = scrubSentryEvent({
      user: {
        id: 'f7300000-0000-4000-8000-000000000201',
        email: 'maria@example.com',
        username: 'Maria Teste',
        ip_address: '192.0.2.1',
      },
      request: {
        url: 'https://crm.example.test/leads?phone=5562999998888',
        data: { body: 'quero a scooter' },
        cookies: 'session=private',
        query_string: 'phone=5562999998888',
        headers: {
          'user-agent': 'CRM browser',
          'content-type': 'application/json',
          authorization: 'Bearer private',
          cookie: 'session=private',
        },
      },
    });

    expect(event.user).toEqual({
      id: 'f7300000-0000-4000-8000-000000000201',
    });
    expect(event.request).toEqual({
      url: 'https://crm.example.test/leads',
      headers: {
        'user-agent': 'CRM browser',
        'content-type': 'application/json',
      },
    });
  });

  it('scrubs nested event strings in log entries and exceptions', () => {
    const event = scrubSentryEvent({
      logentry: {
        message: 'send failed for +55 62 99999-8888',
        params: ['contact 5562999998888@s.whatsapp.net'],
      },
      exception: {
        values: [{ value: 'email maria@example.com' }],
      },
    });

    expect(event).toEqual({
      logentry: {
        message: 'send failed for [phone]',
        params: ['contact [jid]'],
      },
      exception: {
        values: [{ value: 'email [email]' }],
      },
    });
  });

  it('drops console breadcrumbs and removes HTTP query strings', () => {
    expect(
      scrubSentryBreadcrumb({
        category: 'console',
        message: 'phone +55 62 99999-8888',
      }),
    ).toBeNull();

    expect(
      scrubSentryBreadcrumb({
        category: 'http',
        data: {
          url: 'https://api.example.test/contacts?phone=5562999998888',
          pushName: 'Maria Teste',
        },
      }),
    ).toEqual({
      category: 'http',
      data: {
        url: 'https://api.example.test/contacts',
        pushName: '[Filtered]',
      },
    });
  });
});
