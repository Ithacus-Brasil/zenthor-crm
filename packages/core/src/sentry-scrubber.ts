type RecordValue = Record<string, unknown>;

const FILTERED = '[Filtered]';
const UUID_PATTERN = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi;
const JID_PATTERN =
  /\b\d+(?::\d+)?@(?:s\.whatsapp\.net|c\.us|lid|g\.us|broadcast)\b/gi;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_PATTERN =
  /(^|[^A-Z0-9])\+?\(?\d(?:[\s().-]*\d){9,14}\)?(?![A-Z0-9])/gi;
const SENSITIVE_KEYS = new Set([
  'body',
  'text',
  'caption',
  'content',
  'transcript',
  'messagebody',
  'name',
  'fullname',
  'firstname',
  'lastname',
  'pushname',
  'displayname',
  'phone',
  'phonee164',
  'wajid',
  'jid',
  'chatjid',
  'remotejid',
  'email',
  'address',
  'cpf',
  'note',
  'notes',
]);
const REQUEST_KEYS_TO_REMOVE = new Set(['data', 'cookies', 'querystring']);
const ALLOWED_HEADERS = new Set(['content-type', 'user-agent']);

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeKey(key: string): string {
  return key.replace(/[^a-z\d]/gi, '').toLowerCase();
}

function scrubString(value: string): string {
  const uuids: string[] = [];
  const protectedValue = value.replace(UUID_PATTERN, (uuid) => {
    const index = uuids.push(uuid) - 1;
    return `\u0000uuid${index}\u0000`;
  });

  return protectedValue
    .replace(JID_PATTERN, '[jid]')
    .replace(EMAIL_PATTERN, '[email]')
    .replace(PHONE_PATTERN, (_match, prefix: string) => `${prefix}[phone]`)
    .replace(
      /\u0000uuid(\d+)\u0000/g,
      (_match, index: string) => uuids[Number(index)] ?? '',
    );
}

function scrubNested(value: unknown): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map(scrubNested);
  if (!isRecord(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [
      key,
      SENSITIVE_KEYS.has(normalizeKey(key)) ? FILTERED : scrubNested(nested),
    ]),
  );
}

function stripQueryString(value: string): string {
  const index = value.indexOf('?');
  return index === -1 ? value : value.slice(0, index);
}

function scrubRequest(value: unknown): unknown {
  if (!isRecord(value)) return value;

  const request = value;
  for (const key of Object.keys(request)) {
    if (REQUEST_KEYS_TO_REMOVE.has(normalizeKey(key))) {
      delete request[key];
    }
  }

  if (typeof request.url === 'string') {
    request.url = stripQueryString(request.url);
  }
  if (isRecord(request.headers)) {
    request.headers = Object.fromEntries(
      Object.entries(request.headers)
        .filter(([key]) => ALLOWED_HEADERS.has(key.toLowerCase()))
        .map(([key, headerValue]) => [key.toLowerCase(), headerValue]),
    );
  }
  return request;
}

export function scrubSentryEvent<T extends object>(event: T): T {
  const scrubbed = scrubNested(event);
  if (!isRecord(scrubbed)) return event;

  if (isRecord(scrubbed.user)) {
    scrubbed.user =
      scrubbed.user.id === undefined ? {} : { id: scrubbed.user.id };
  }
  if ('request' in scrubbed) {
    scrubbed.request = scrubRequest(scrubbed.request);
  }

  return scrubbed as T;
}

export function scrubSentryBreadcrumb<T extends object>(
  breadcrumb: T,
): T | null {
  const scrubbed = scrubNested(breadcrumb);
  if (!isRecord(scrubbed)) return breadcrumb;
  if (typeof scrubbed.category === 'string') {
    if (scrubbed.category.toLowerCase() === 'console') return null;
    if (['http', 'fetch'].includes(scrubbed.category.toLowerCase())) {
      if (isRecord(scrubbed.data) && typeof scrubbed.data.url === 'string') {
        scrubbed.data.url = stripQueryString(scrubbed.data.url);
      }
      if (typeof scrubbed.url === 'string') {
        scrubbed.url = stripQueryString(scrubbed.url);
      }
    }
  }

  return scrubbed as T;
}
