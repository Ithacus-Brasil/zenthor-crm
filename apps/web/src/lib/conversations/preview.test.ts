import { describe, expect, it } from 'vitest';
import { mapConversationPreview } from './preview';

describe('mapConversationPreview', () => {
  it.each([
    ['📷 Foto', 'camera', 'Foto'],
    ['🎥 Vídeo', 'video', 'Vídeo'],
    ['🎤 Áudio', 'mic', 'Áudio'],
    ['📄 Documento', 'fileText', 'Documento'],
    ['📍 Localização', 'mapPin', 'Localização'],
  ] as const)('maps %s to its icon and text', (preview, icon, text) => {
    expect(mapConversationPreview(preview)).toEqual({ icon, text });
  });

  it('adds an available audio duration', () => {
    expect(mapConversationPreview('🎤 Áudio', 63.8)).toEqual({
      icon: 'mic',
      text: 'Áudio · 1:03',
    });
  });

  it.each(['Figurinha', 'Reação', 'Mensagem não suportada', 'Texto 📷 Foto'])(
    'preserves previews without a known prefix: %s',
    (preview) => {
      expect(mapConversationPreview(preview)).toEqual({
        icon: null,
        text: preview,
      });
    },
  );

  it('returns an empty preview for null values', () => {
    expect(mapConversationPreview(null)).toEqual({ icon: null, text: '' });
  });
});
