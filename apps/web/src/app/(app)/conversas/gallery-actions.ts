'use server';

import { getCurrentUser } from '@/lib/auth/current-user';
import { getMediaLibrary } from '@/lib/inventory/media-server';

export async function loadConversationGalleryAction() {
  await getCurrentUser();
  const library = await getMediaLibrary();

  return library.flatMap((product) => {
    const media = product.media.filter((item) => item.kind === 'image');
    return media.length > 0 ? [{ ...product, media }] : [];
  });
}
