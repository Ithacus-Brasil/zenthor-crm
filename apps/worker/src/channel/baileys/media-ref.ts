import { getContentType, type WAMessage } from '@whiskeysockets/baileys';
import { NonRetryableError } from '../../errors.js';

const WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
] as const;

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function unwrapContent(
  content: WAMessage['message'],
): WAMessage['message'] {
  let current = content;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const object = asObject(current);
    const nested = WRAPPER_KEYS.map((key) => asObject(object?.[key])?.message)
      .find((message) => message !== undefined);
    if (!nested) return current;
    current = nested as WAMessage['message'];
  }
  return current;
}

function invalidMediaPath(): never {
  throw new NonRetryableError('invalid media path');
}

export function validateBaileysMediaPath(
  message: WAMessage['message'],
): void {
  const content = unwrapContent(message);
  const contentType = content ? getContentType(content) : undefined;
  const contentValue = contentType
    ? asObject(asObject(content)?.[contentType])
    : null;
  if (!contentValue) return;

  const directPath = contentValue.directPath;
  if (
    directPath !== undefined &&
    directPath !== null &&
    (typeof directPath !== 'string' || !/^\/[^@\s]*$/.test(directPath))
  ) {
    invalidMediaPath();
  }

  const url = contentValue.url;
  if (url === undefined || url === null) return;

  try {
    const parsed = new URL(String(url));
    if (
      parsed.protocol !== 'https:' ||
      !parsed.hostname.endsWith('.whatsapp.net')
    ) {
      invalidMediaPath();
    }
  } catch {
    invalidMediaPath();
  }
}
