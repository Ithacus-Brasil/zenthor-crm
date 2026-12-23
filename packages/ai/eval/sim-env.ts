import { isWithinOpeningHours } from '@zenthor/core';
import type { OpeningHours } from '@zenthor/core';
import type {
  AgentConfig,
  ContactSnapshot,
  ContactUsage,
  ContactUpdate,
  InventoryItem,
  PaymentInterest,
  PurchaseType,
} from '../src/config-snapshot.js';
import type { AgentEnvironment } from '../src/tools.js';

export type SimulationEvent =
  | {
      kind: 'contact';
      field: 'name' | 'city' | 'modelInterest' | 'colorInterest';
      value: string;
    }
  | { kind: 'contact'; field: 'inGoiania'; value: boolean }
  | { kind: 'contact'; field: 'purchaseType'; value: PurchaseType }
  | { kind: 'contact'; field: 'paymentInterest'; value: PaymentInterest[] }
  | { kind: 'contact'; field: 'usage'; value: ContactUsage }
  | { kind: 'contact'; field: 'dailyDistanceKm'; value: number }
  | {
      kind: 'photos';
      label: string;
      color: string | null;
      caption: string | null;
      sent: number;
    }
  | { kind: 'intro'; text: string }
  | { kind: 'lineup'; sent: number }
  | { kind: 'visit'; startsAt: string };

export type SimulationEnvironment = AgentEnvironment & {
  events: SimulationEvent[];
  getContact(): ContactSnapshot;
  recordLineup(sent: number): void;
};

export type CreateSimulationEnvironmentInput = {
  inventory: InventoryItem[];
  photoCounts: ReadonlyMap<string, number>;
  contact: ContactSnapshot;
  config: AgentConfig;
  products: InventoryItem[];
  now: Date;
};

export function createSimulationEnvironment({
  inventory,
  photoCounts,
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
      ? (row.opens_at.slice(0, 5) as NonNullable<
          OpeningHours[number]['opensAt']
        >)
      : null,
    closesAt: row.closes_at
      ? (row.closes_at.slice(0, 5) as NonNullable<
          OpeningHours[number]['closesAt']
        >)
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
      return structuredClone(
        inventory.map((item) => ({
          ...item,
          chargeCostBrl: item.chargeCostBrl ?? null,
        })),
      );
    },
    async sendProductPhotos({ productId, variantId, max, caption, intro }) {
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
        count = photoCounts.get(`${productId}:${variantId}`) ?? 0;
      } else {
        for (const [key, value] of photoCounts) {
          if (key.startsWith(`${productId}:`)) count += value;
        }
      }
      if (count === 0) return { error: 'no_photos' };

      const sent = Math.min(max, count);
      if (intro !== undefined && intro !== null && sent > 0) {
        events.push({ kind: 'intro', text: intro });
      }
      events.push({
        kind: 'photos',
        label: product.label,
        color: variant?.color ?? null,
        caption,
        sent,
      });
      return { sent };
    },
    recordLineup(sent) {
      events.push({ kind: 'lineup', sent });
    },
    async updateContact(update: ContactUpdate) {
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

      if (update.name !== undefined) {
        const nameChanged = update.name !== contact.name;
        if (nameChanged || contact.nameFromProfile) {
          contact = {
            ...contact,
            name: update.name,
            nameFromProfile: false,
          };
        }
        if (nameChanged) {
          events.push({ kind: 'contact', field: 'name', value: update.name });
        }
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
      if (
        update.inGoiania !== undefined &&
        update.inGoiania !== contact.inGoiania
      ) {
        contact = { ...contact, inGoiania: update.inGoiania };
        events.push({
          kind: 'contact',
          field: 'inGoiania',
          value: update.inGoiania,
        });
      }
      if (
        update.purchaseType !== undefined &&
        update.purchaseType !== contact.purchaseType
      ) {
        contact = { ...contact, purchaseType: update.purchaseType };
        events.push({
          kind: 'contact',
          field: 'purchaseType',
          value: update.purchaseType,
        });
      }
      if (update.paymentInterest !== undefined) {
        const paymentInterest = [...update.paymentInterest];
        if (paymentInterest.join(',') !== contact.paymentInterest.join(',')) {
          contact = { ...contact, paymentInterest };
          events.push({
            kind: 'contact',
            field: 'paymentInterest',
            value: paymentInterest,
          });
        }
      }
      if (
        update.colorInterest !== undefined &&
        update.colorInterest !== contact.colorInterest
      ) {
        contact = { ...contact, colorInterest: update.colorInterest };
        events.push({
          kind: 'contact',
          field: 'colorInterest',
          value: update.colorInterest,
        });
      }
      if (update.usage !== undefined && update.usage !== contact.usage) {
        contact = { ...contact, usage: update.usage };
        events.push({ kind: 'contact', field: 'usage', value: update.usage });
      }
      if (
        update.dailyDistanceKm !== undefined &&
        update.dailyDistanceKm !== contact.dailyDistanceKm
      ) {
        contact = { ...contact, dailyDistanceKm: update.dailyDistanceKm };
        events.push({
          kind: 'contact',
          field: 'dailyDistanceKm',
          value: update.dailyDistanceKm,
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
