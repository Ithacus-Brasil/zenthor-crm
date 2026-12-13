import Link from 'next/link';
import { SavedFilesLibrary } from '@/components/inventory/saved-files-library';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  isSavedFileCategory,
  type SavedFileCategoryFilter,
} from '@/lib/inventory/saved-files';
import { getSavedFilesPageData } from '@/lib/inventory/saved-files-server';
import { ptBR } from '@/lib/i18n/pt-BR';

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
    <div className="w-full space-y-5">
      <header>
        <h1 className="text-page-title text-marinho">
          {ptBR.inventory.savedFiles.title}
        </h1>
      </header>

      <nav
        aria-label={ptBR.inventory.breadcrumb}
        className="border-b border-fio"
      >
        <div className="flex gap-6">
          <Link
            className="inline-flex border-b-2 border-transparent px-1 py-3 text-[14px] font-medium text-texto2 hover:text-marinho"
            href="/estoque"
          >
            {ptBR.inventory.modelsTab}
          </Link>
          <Link
            aria-current="page"
            className="inline-flex border-b-2 border-marinho px-1 py-3 text-[14px] font-semibold text-marinho"
            href="/estoque/arquivos"
          >
            {ptBR.inventory.savedFiles.tab}
          </Link>
        </div>
      </nav>

      <SavedFilesLibrary
        initialFiles={pageData.files}
        products={pageData.products}
        canManage={user.permissions.includes('inventory.edit')}
        storeName={pageData.storeName}
        storeAddress={pageData.storeAddress}
        selectedCategory={selectedCategory}
      />
    </div>
  );
}
