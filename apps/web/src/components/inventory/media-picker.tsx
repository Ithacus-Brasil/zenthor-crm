'use client';

import Image from 'next/image';
import { isValidElement, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  groupMedia,
  type MediaGroup,
  type MediaLibrary,
  type PickedMedia,
} from '@/lib/inventory/media';

export type {
  InventoryMedia,
  MediaLibrary,
  MediaLibraryProduct,
  MediaVariant,
  PickedMedia,
} from '@/lib/inventory/media';

export type MediaPickerProps = {
  library: MediaLibrary;
  onSelect: (item: PickedMedia) => void;
  trigger?: ReactNode;
};

function modelLabel(product: MediaLibrary[number]) {
  return [product.brand, product.model, product.version]
    .filter(Boolean)
    .join(' ');
}

export function MediaPicker({ library, onSelect, trigger }: MediaPickerProps) {
  const [open, setOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState(
    library[0]?.id ?? '',
  );
  const [selectedGroupKey, setSelectedGroupKey] =
    useState<MediaGroup['key']>('general');
  const selectedProduct =
    library.find((product) => product.id === selectedProductId) ?? library[0];
  const groups = selectedProduct
    ? groupMedia(selectedProduct.media, selectedProduct.variants)
    : [];
  const selectedGroup =
    groups.find((group) => group.key === selectedGroupKey) ?? groups[0];
  const triggerNode = trigger ?? (
    <Button type="button" variant="outline">
      {ptBR.inventory.media.pick}
    </Button>
  );

  function selectProduct(productId: string) {
    setSelectedProductId(productId);
    setSelectedGroupKey('general');
  }

  function selectMedia(
    item: MediaLibrary[number]['media'][number],
    productId: string,
  ) {
    onSelect({
      id: item.id,
      productId: item.product_id,
      variantId: item.variant_id,
      storagePath: item.storage_path,
      mime: item.mime,
      kind: item.kind,
      signedUrl: item.signedUrl,
    });
    setOpen(false);
    setSelectedProductId(productId);
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        {isValidElement(triggerNode) ? (
          triggerNode
        ) : (
          <Button type="button" variant="outline">
            {triggerNode}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <DialogTitle>{ptBR.inventory.media.pickerTitle}</DialogTitle>
              <DialogDescription>
                {ptBR.inventory.media.pickerDescription}
              </DialogDescription>
            </div>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {ptBR.inventory.media.closeDialog}
              </Button>
            </DialogClose>
          </div>
        </DialogHeader>
        {library.length === 0 ? (
          <p className="rounded-lg border border-neutral-200 p-4 text-sm text-neutral-600">
            {ptBR.inventory.media.noProducts}
          </p>
        ) : (
          <div className="space-y-5">
            <div className="max-w-md space-y-2">
              <Label htmlFor="media-picker-product">
                {ptBR.inventory.media.selectModel}
              </Label>
              <Select
                onValueChange={selectProduct}
                value={selectedProduct?.id ?? ''}
              >
                <SelectTrigger id="media-picker-product">
                  <SelectValue placeholder={ptBR.inventory.media.selectModel} />
                </SelectTrigger>
                <SelectContent>
                  {library.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {modelLabel(product)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedProduct && groups.length > 0 ? (
              <>
                <div
                  aria-label={ptBR.inventory.media.selectGroup}
                  className="flex flex-wrap gap-2"
                  role="group"
                >
                  {groups.map((group) => {
                    const variant =
                      group.key === 'general'
                        ? null
                        : selectedProduct.variants.find(
                            (item) => item.id === group.key,
                          );

                    return (
                      <Button
                        aria-pressed={selectedGroup?.key === group.key}
                        key={group.key}
                        onClick={() => setSelectedGroupKey(group.key)}
                        type="button"
                        variant={
                          selectedGroup?.key === group.key
                            ? 'default'
                            : 'outline'
                        }
                      >
                        {group.label}
                        {variant?.quantity === 0 ? (
                          <Badge variant="outline">
                            {ptBR.inventory.media.outOfStock}
                          </Badge>
                        ) : null}
                      </Button>
                    );
                  })}
                </div>
                {selectedGroup?.items.length ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {selectedGroup.items.map((item, index) => {
                      const variant =
                        item.variant_id === null
                          ? null
                          : selectedProduct.variants.find(
                              (current) => current.id === item.variant_id,
                            );
                      const outOfStock = variant?.quantity === 0;

                      return (
                        <button
                          aria-label={`${ptBR.inventory.media.selectMedia}: ${modelLabel(selectedProduct)}, ${selectedGroup.label} ${index + 1}`}
                          className="group relative overflow-hidden rounded-lg border border-neutral-200 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 disabled:cursor-not-allowed disabled:opacity-70"
                          disabled={outOfStock}
                          key={item.id}
                          onClick={() => selectMedia(item, selectedProduct.id)}
                          type="button"
                        >
                          {item.kind === 'image' ? (
                            <Image
                              alt={`${ptBR.inventory.media.thumbnailAlt} ${selectedGroup.label}`}
                              className="aspect-[4/3] h-auto w-full object-cover"
                              height={360}
                              src={item.signedUrl}
                              unoptimized
                              width={480}
                            />
                          ) : (
                            <video
                              aria-label={`${ptBR.inventory.media.thumbnailAlt} ${selectedGroup.label}`}
                              className="aspect-[4/3] w-full bg-neutral-100 object-cover"
                              preload="metadata"
                              src={item.signedUrl}
                            />
                          )}
                          {outOfStock ? (
                            <Badge
                              className="absolute left-2 top-2"
                              variant="destructive"
                            >
                              {ptBR.inventory.media.outOfStock}
                            </Badge>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-lg border border-neutral-200 p-4 text-sm text-neutral-600">
                    {ptBR.inventory.media.noMedia}
                  </p>
                )}
              </>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
