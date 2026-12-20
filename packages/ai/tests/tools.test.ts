import { describe, expect, it, vi } from 'vitest';
import { buildSystemPrompt } from '../src/prompt.js';
import {
  AGENT_RESPONSE_ZOD_SCHEMA,
  executeToolCall,
  TOOL_DEFINITIONS,
} from '../src/tools.js';
import type { ToolCall } from '../src/provider.js';
import {
  EMPTY_SLOTS,
  makeConfig,
  makeContact,
  makeEnvironment,
  PRODUCT,
  TEST_NOW,
} from './fixtures.js';

function toolCall(name: string, args: unknown): ToolCall {
  return {
    id: 'call-1',
    name,
    arguments: JSON.stringify(args),
  };
}

describe('AI tools', () => {
  it('hides out-of-stock colors and prices when price disclosure is disabled', async () => {
    const config = makeConfig();
    const environment = makeEnvironment([PRODUCT]);
    const prompt = buildSystemPrompt(
      config,
      [PRODUCT],
      makeContact(),
      TEST_NOW,
    );
    const inventoryResult = await executeToolCall(
      toolCall('get_inventory', { model: null }),
      environment,
      config,
      [PRODUCT],
    );
    const photoResult = await executeToolCall(
      toolCall('send_product_photos', {
        model: PRODUCT.label,
        color: 'Azul',
        max: 2,
      }),
      environment,
      config,
      [PRODUCT],
    );

    expect(prompt).toContain('Vermelha (2)');
    expect(prompt).not.toContain('Azul (0)');
    expect(prompt).not.toContain('R$ 12.500');
    expect(inventoryResult.result).toEqual([
      {
        model: PRODUCT.label,
        specs: PRODUCT.specs,
        colors: [{ color: 'Vermelha', quantity: 2 }],
      },
    ]);
    expect(photoResult.result).toEqual({ error: 'out_of_stock' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('includes prices in inventory only when price disclosure is enabled', async () => {
    const config = makeConfig({ can_state_prices: true });
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('get_inventory', { model: null }),
      environment,
      config,
      [PRODUCT],
    );

    expect(result.result).toEqual([
      {
        model: PRODUCT.label,
        specs: PRODUCT.specs,
        price: PRODUCT.price,
        colors: [{ color: 'Vermelha', quantity: 2 }],
      },
    ]);
  });

  it('sends photos for an exact in-stock variant and refreshes inventory', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: PRODUCT.label,
        color: 'Vermelha',
        max: 3,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ sent: 1 });
    expect(result.refreshInventory).toBe(true);
    expect(environment.sendProductPhotos).toHaveBeenCalledWith({
      productId: PRODUCT.productId,
      variantId: 'variant-red',
      max: 3,
    });
  });

  it('sends one photo per offerable model in the lineup', async () => {
    const secondProduct = {
      ...PRODUCT,
      productId: 'product-ztx-lite',
      label: 'Zenthor ZTX Lite',
    };
    const outOfStock = {
      ...PRODUCT,
      productId: 'product-out-of-stock',
      label: 'Zenthor ZTX Out of Stock',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const inventory = [PRODUCT, secondProduct, outOfStock];
    const environment = makeEnvironment(inventory);
    const result = await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      inventory,
    );

    expect(result.result).toEqual({
      sent: 2,
      models: [PRODUCT.label, secondProduct.label],
    });
    expect(result.refreshInventory).toBe(true);
    expect(environment.sendProductPhotos).toHaveBeenNthCalledWith(1, {
      productId: PRODUCT.productId,
      variantId: null,
      max: 1,
    });
    expect(environment.sendProductPhotos).toHaveBeenNthCalledWith(2, {
      productId: secondProduct.productId,
      variantId: null,
      max: 1,
    });
    expect(environment.recordLineup).toHaveBeenCalledWith(2);
  });

  it('returns no_models when no model can be offered', async () => {
    const inventory = [
      {
        ...PRODUCT,
        colors: [{ variantId: 'variant-red', color: 'Vermelha', quantity: 0 }],
      },
    ];
    const environment = makeEnvironment(inventory);
    const result = await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      inventory,
    );

    expect(result.result).toEqual({ error: 'no_models' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
    expect(environment.recordLineup).not.toHaveBeenCalled();
  });

  it('does not refresh inventory when a lineup sends no photos', async () => {
    const environment = makeEnvironment([PRODUCT]);
    vi.mocked(environment.sendProductPhotos).mockResolvedValue({
      error: 'no_photos',
    });
    const result = await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ sent: 0, models: [] });
    expect(result.refreshInventory).toBeUndefined();
    expect(environment.recordLineup).not.toHaveBeenCalled();
  });

  it('allows visits for configured cities and hands off after scheduling', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: PRODUCT.label,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact({ city: 'Goiânia' }),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
    expect(result.handoff).toEqual({
      reason: 'visit_scheduled',
      qualificationComplete: false,
      source: 'visit_scheduled',
    });
  });

  it('allows a visit outside the configured cities when the contact can be in Goiânia', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
      }),
      environment,
      makeConfig({ visit_cities: ['Goiânia'] }),
      [PRODUCT],
      makeContact({ city: 'Anápolis', inGoiania: true }),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
  });

  it('allows a visit when the contact can come to Goiânia and has no city yet', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact({ inGoiania: true }),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
  });

  it('rejects visits for missing or unsupported cities', async () => {
    const environment = makeEnvironment();
    const args = {
      starts_at: '2026-12-18T10:00:00-03:00',
      model: null,
    };
    const cityUnknown = await executeToolCall(
      toolCall('schedule_visit', args),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact(),
    );
    const otherCity = await executeToolCall(
      toolCall('schedule_visit', args),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact({ city: 'Anápolis' }),
    );

    expect(cityUnknown.result).toEqual({ error: 'city_unknown' });
    expect(otherCity.result).toEqual({ error: 'other_city' });
    expect(environment.scheduleVisit).not.toHaveBeenCalled();
  });

  it('does not hand off successful visits when that setting is disabled', async () => {
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
      }),
      makeEnvironment(),
      makeConfig({ handoff_on_visit_scheduled: false }),
      [PRODUCT],
      makeContact({ city: 'Goiânia' }),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
    expect(result.handoff).toBeUndefined();
  });

  it('rejects invalid tool arguments before calling the environment', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('get_inventory', { model: null, unexpected: true }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'invalid_arguments' });
    expect(environment.getInventory).not.toHaveBeenCalled();
  });

  it('defines strict tool schemas and the requested lineup description', () => {
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual([
      'get_inventory',
      'send_product_photos',
      'send_lineup',
      'schedule_visit',
      'handoff',
    ]);
    expect(
      TOOL_DEFINITIONS.every((tool) => {
        const schema = tool.parameters as { additionalProperties?: boolean };
        return schema.additionalProperties === false;
      }),
    ).toBe(true);

    const lineup = TOOL_DEFINITIONS.find((tool) => tool.name === 'send_lineup');
    expect(lineup?.description).toBe(
      'Envia uma foto de cada modelo disponível. Use quando o cliente pedir catálogo, quais modelos, fotos, ou mandar foto de uma moto perguntando se vocês têm.',
    );
    expect(lineup?.parameters).toMatchObject({
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    });
  });

  it('requires every structured response field and rejects extra properties', () => {
    const valid = {
      messages: ['Olá.'],
      notes: [],
      slots: EMPTY_SLOTS,
    };
    const missingSlot = {
      ...valid,
      slots: {
        name: null,
        city: null,
        model_interest: null,
        color: null,
        in_goiania: null,
        purchase_type: null,
        payment_interest: [],
        usage: null,
      },
    };

    expect(AGENT_RESPONSE_ZOD_SCHEMA.safeParse(valid).success).toBe(true);
    expect(
      AGENT_RESPONSE_ZOD_SCHEMA.safeParse({
        ...valid,
        unexpected: true,
      }).success,
    ).toBe(false);
    expect(AGENT_RESPONSE_ZOD_SCHEMA.safeParse(missingSlot).success).toBe(
      false,
    );
  });
});
