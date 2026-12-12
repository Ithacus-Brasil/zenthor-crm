import { describe, expect, it } from 'vitest';
import { NonRetryableError } from '../../errors.js';
import { validateBaileysMediaPath } from './media-ref.js';

describe('validateBaileysMediaPath', () => {
  it('accepts direct paths and HTTPS WhatsApp media URLs', () => {
    expect(() =>
      validateBaileysMediaPath({
        imageMessage: {
          directPath: '/v/t62.7118-24/example',
          url: 'https://mmg.whatsapp.net/v/t62.7118-24/example',
        },
      }),
    ).not.toThrow();
  });

  it.each([
    { imageMessage: { directPath: '@evil.com/x' } },
    { imageMessage: { directPath: '/x @evil.com' } },
    { imageMessage: { url: 'http://mmg.whatsapp.net/x' } },
    { imageMessage: { url: 'https://evil.example/x' } },
    { imageMessage: { url: 'not a URL' } },
  ])('rejects unsafe media locations', (message) => {
    expect(() => validateBaileysMediaPath(message)).toThrow(
      new NonRetryableError('invalid media path'),
    );
  });
});
