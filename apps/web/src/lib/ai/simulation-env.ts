import { isWithinOpeningHours, type OpeningHours } from '@zenthor/core';
import type { AgentConfig, ContactSnapshot, InventoryItem } from '@zenthor/ai';
import type { AgentEnvironment } from '@zenthor/ai';

export type SimulationEvent =
  | { kind: 'contact'; field: 'name' | 'city'; value: string }
  | { kind: 'contact'; field: 'modelInterest'; value: string }
  | {
      kind: 'photos';
      label: string;
      color: string | null;
      sent: number;
    }
  | { kind: 'catalog' }
  | { kind: 'visit'; startsAt: string };

export type SimulationEnvironment = AgentEnvironment & {
  events: SimulationEvent[];
  getContact(): ContactSnapshot;
};

export type CreateSimulationEnvironmentInput = {
  inventory: InventoryItem[];
  photoCounts: ReadonlyMap<string, number>;
  catalogFileIds: string[];
  contact: ContactSnapshot;
  config: AgentConfig;
  products: InventoryItem[];
  now: Date;
};

export function photoCountKey(productId: string, variantId: string | null) {
  return `${productId}:${variantId ?? ''}`;
}

export function createSimulationEnvironment({
  inventory,
  photoCounts,
  catalogFileIds,
  contact: initialContact,
  config,
  products,
  now,
}: CreateSimulationEnvironmentInput): SimulationEnvironment {
  const events: SimulationEvent[] = [];
  let contact = structuredClone(initialContact);
  const openingHours: OpeningHours = config.openingHours.map((row) => ({
    weekday: row.weekday as OpeningHours[number]['weekday'],
    opensAt: row.opens_at
      ? (row.opens_at.slice(0, 5) as OpeningHours[number]['opensAt'])
      : null,
    closesAt: row.closes_at
      ? (row.closes_at.slice(0, 5) as OpeningHours[number]['closesAt'])
      : null,
    closed: row.closed,
  }));
  const holidays = config.upcomingHolidays.map(({ date }) => ({
    date: date as `${number}${number}${number}${number}-${number}${number}-${number}${number}`,
  }));

  return {
    events,
    getContact: () => structuredClone(contact),
    async getInventory() {
      return structuredClone(inventory);
    },
    async sendProductPhotos({ productId, variantId, max }) {
      const product = products.find((item) => item.productId === productId);
      if (!product) return { error: 'unknown_product' };

      const variant =
        variantId === null
          ? null
          : product.colors.find((item) => item.variantId === variantId);
      if (variantId !== null && !variant) {
        return { error: 'unknown_product' };
      }

      let count = 0;
      if (variantId !== null) {
        count = photoCounts.get(photoCountKey(productId, variantId)) ?? 0;
      } else {
        for (const [key, value] of photoCounts) {
          if (key.startsWith(`${productId}:`)) count += value;
        }
      }
      if (count === 0) return { error: 'no_photos' };

      const sent = Math.min(max, count);
      events.push({
        kind: 'photos',
        label: product.label,
        color: variant?.color ?? null,
        sent,
      });
      return { sent };
    },
    async sendCatalog() {
      if (catalogFileIds.length === 0) return { error: 'no_catalog' };
      events.push({ kind: 'catalog' });
      return { sent: 1 };
    },
    async updateContact(update) {
      const modelInterestProduct =
        update.modelInterestProductId === undefined
          ? null
          : products.find(
              (product) => product.productId === update.modelInterestProductId,
            );
      if (
        update.modelInterestProductId !== undefined &&
        !modelInterestProduct
      ) {
        return { error: 'unknown_product' };
      }

      if (update.name !== undefined && update.name !== contact.name) {
        contact = { ...contact, name: update.name };
        events.push({ kind: 'contact', field: 'name', value: update.name });
      }
      if (update.city !== undefined && update.city !== contact.city) {
        contact = { ...contact, city: update.city };
        events.push({ kind: 'contact', field: 'city', value: update.city });
      }
      if (
        modelInterestProduct &&
        contact.modelInterest?.productId !== modelInterestProduct.productId
      ) {
        contact = {
          ...contact,
          modelInterest: {
            productId: modelInterestProduct.productId,
            label: modelInterestProduct.label,
          },
        };
        events.push({
          kind: 'contact',
          field: 'modelInterest',
          value: modelInterestProduct.label,
        });
      }

      return structuredClone(contact);
    },
    async scheduleVisit({ startsAt }) {
      const start = new Date(startsAt);
      if (
        !Number.isFinite(start.getTime()) ||
        start.getTime() < now.getTime()
      ) {
        return { error: 'in_past' };
      }

      const end = new Date(start.getTime() + 60 * 60 * 1000);
      if (!isWithinOpeningHours(start, end, openingHours, holidays)) {
        return { error: 'outside_opening_hours' };
      }

      events.push({ kind: 'visit', startsAt });
      return { visitId: 'simulado', startsAt };
    },
  };
}
