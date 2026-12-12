import { formatMediaDuration } from './media';

export type ConversationPreviewIcon =
  'camera' | 'video' | 'mic' | 'fileText' | 'mapPin';

export type MappedConversationPreview = {
  icon: ConversationPreviewIcon | null;
  text: string;
};

const previewPrefixes: {
  prefix: string;
  icon: ConversationPreviewIcon;
}[] = [
  { prefix: '📷 ', icon: 'camera' },
  { prefix: '🎥 ', icon: 'video' },
  { prefix: '🎤 ', icon: 'mic' },
  { prefix: '📄 ', icon: 'fileText' },
  { prefix: '📍 ', icon: 'mapPin' },
];

export function mapConversationPreview(
  preview: string | null,
  audioDurationSeconds?: number | null,
): MappedConversationPreview {
  if (!preview) return { icon: null, text: '' };

  const matchedPrefix = previewPrefixes.find(({ prefix }) =>
    preview.startsWith(prefix),
  );
  if (!matchedPrefix) return { icon: null, text: preview };

  const text = preview.slice(matchedPrefix.prefix.length);
  if (
    matchedPrefix.icon === 'mic' &&
    typeof audioDurationSeconds === 'number' &&
    Number.isFinite(audioDurationSeconds) &&
    audioDurationSeconds > 0
  ) {
    return {
      icon: matchedPrefix.icon,
      text: `${text} · ${formatMediaDuration(audioDurationSeconds)}`,
    };
  }

  return { icon: matchedPrefix.icon, text };
}
