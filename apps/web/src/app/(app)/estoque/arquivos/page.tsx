import { SavedFilesLibrary } from '@/components/inventory/saved-files-library';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  isSavedFileCategory,
  type SavedFileCategoryFilter,
} from '@/lib/inventory/saved-files';
import { getSavedFilesPageData } from '@/lib/inventory/saved-files-server';

type SavedFilesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SavedFilesPage({
  searchParams,
}: SavedFilesPageProps) {
  const [{ categoria }, user, pageData] = await Promise.all([
    searchParams,
    getCurrentUser(),
    getSavedFilesPageData(),
  ]);
  const categoryValue = Array.isArray(categoria) ? categoria[0] : categoria;
  const selectedCategory: SavedFileCategoryFilter =
    categoryValue && isSavedFileCategory(categoryValue) ? categoryValue : 'all';

  return (
    <SavedFilesLibrary
      initialFiles={pageData.files}
      products={pageData.products}
      canManage={user.permissions.includes('inventory.edit')}
      storeName={pageData.storeName}
      storeAddress={pageData.storeAddress}
      selectedCategory={selectedCategory}
    />
  );
}
