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
const STANDARD_CONTEXTS = new Set([
  'os',
  'runtime',
  'browser',
  'device',
  'app',
  'trace',
  'culture',
  'cloud_resource',
  'response',
]);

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

function scrubStrings(value: unknown): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map(scrubStrings);
  if (!isRecord(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [key, scrubStrings(nested)]),
  );
}

function stripQueryString(value: string): string {
  const index = value.indexOf('?');
  return index === -1 ? value : value.slice(0, index);
}

function stripQueryAndHash(value: string): string {
  const index = value.search(/[?#]/);
  return index === -1 ? value : value.slice(0, index);
}

function scrubRequest(value: unknown): unknown {
  if (!isRecord(value)) return value;

  const request = scrubNested(value);
  if (!isRecord(request)) return value;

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

function scrubStacktrace(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.frames)) return value;

  return {
    ...value,
    frames: value.frames.map((frame) => {
      if (!isRecord(frame)) return frame;

      const scrubbed = { ...frame };
      delete scrubbed.vars;
      delete scrubbed.pre_context;
      delete scrubbed.context_line;
      delete scrubbed.post_context;
      return scrubbed;
    }),
  };
}

function scrubException(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.values)) return value;

  return {
    ...value,
    values: value.values.map((item) => {
      if (!isRecord(item)) return item;

      const scrubbed = { ...item };
      if (typeof item.value === 'string') {
        scrubbed.value = scrubString(item.value);
      }
      if ('stacktrace' in item) {
        scrubbed.stacktrace = scrubStacktrace(item.stacktrace);
      }
      return scrubbed;
    }),
  };
}

function scrubThreads(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.values)) return value;

  return {
    ...value,
    values: value.values.map((thread) => {
      if (!isRecord(thread) || !('stacktrace' in thread)) return thread;
      return {
        ...thread,
        stacktrace: scrubStacktrace(thread.stacktrace),
      };
    }),
  };
}

function scrubBreadcrumbs(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.values)) return value;

  const values = value.values.flatMap((breadcrumb) => {
    if (!isRecord(breadcrumb)) return [breadcrumb];
    const scrubbed = scrubSentryBreadcrumb(breadcrumb);
    return scrubbed === null ? [] : [scrubbed];
  });

  return { ...value, values };
}

export function scrubSentryEvent<T extends object>(event: T): T {
  if (!isRecord(event)) return event;

  const scrubbed: RecordValue = { ...event };
  for (const key of ['extra', 'tags']) {
    if (key in scrubbed) scrubbed[key] = scrubNested(scrubbed[key]);
  }

  if ('user' in scrubbed) {
    const user = scrubNested(scrubbed.user);
    scrubbed.user = isRecord(user)
      ? user.id === undefined
        ? {}
        : { id: user.id }
      : {};
  }

  if ('request' in scrubbed) {
    scrubbed.request = scrubRequest(scrubbed.request);
  }

  if (isRecord(scrubbed.contexts)) {
    const contexts = { ...scrubbed.contexts };
    for (const [key, value] of Object.entries(contexts)) {
      if (!STANDARD_CONTEXTS.has(key.toLowerCase())) {
        contexts[key] = scrubNested(value);
      }
    }
    scrubbed.contexts = contexts;
  }

  if (typeof scrubbed.message === 'string') {
    scrubbed.message = scrubString(scrubbed.message);
  }
  if (isRecord(scrubbed.logentry)) {
    const logentry = { ...scrubbed.logentry };
    for (const key of ['message', 'formatted', 'params']) {
      if (key in logentry) logentry[key] = scrubStrings(logentry[key]);
    }
    scrubbed.logentry = logentry;
  }
  if ('exception' in scrubbed) {
    scrubbed.exception = scrubException(scrubbed.exception);
  }
  if ('stacktrace' in scrubbed) {
    scrubbed.stacktrace = scrubStacktrace(scrubbed.stacktrace);
  }
  if ('threads' in scrubbed) {
    scrubbed.threads = scrubThreads(scrubbed.threads);
  }
  if ('breadcrumbs' in scrubbed) {
    scrubbed.breadcrumbs = scrubBreadcrumbs(scrubbed.breadcrumbs);
  }

  return scrubbed as T;
}

export function scrubSentryBreadcrumb<T extends object>(
  breadcrumb: T,
): T | null {
  if (!isRecord(breadcrumb)) return breadcrumb;

  const scrubbed: RecordValue = { ...breadcrumb };
  if (typeof scrubbed.message === 'string') {
    scrubbed.message = scrubString(scrubbed.message);
  }
  if ('data' in scrubbed) {
    scrubbed.data = scrubNested(scrubbed.data);
  }

  if (typeof scrubbed.category === 'string') {
    const category = scrubbed.category.toLowerCase();
    if (category === 'console' || category.startsWith('ui.')) return null;

    if (category === 'navigation' && isRecord(scrubbed.data)) {
      for (const key of ['from', 'to']) {
        if (typeof scrubbed.data[key] === 'string') {
          scrubbed.data[key] = stripQueryAndHash(scrubbed.data[key]);
        }
      }
    }

    if (['http', 'fetch'].includes(category)) {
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
