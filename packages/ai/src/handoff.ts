import { renderTemplate } from '@zenthor/core';

export function renderHandoffMessage(
  template: string,
  values: { name: string; sellerName: string; storeName: string },
): string {
  return renderTemplate(template, {
    name: values.name,
    seller_name: values.sellerName,
    store_name: values.storeName,
  }).text;
}
