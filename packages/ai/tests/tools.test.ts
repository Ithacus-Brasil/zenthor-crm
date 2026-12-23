import { describe, expect, it, vi } from 'vitest';
import { buildSystemPrompt } from '../src/prompt.js';
import {
  AGENT_RESPONSE_SCHEMA_V2,
  AGENT_RESPONSE_ZOD_SCHEMA,
  AGENT_RESPONSE_ZOD_SCHEMA_V2,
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
      caption: null,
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
      variantId: 'variant-red',
      max: 1,
      caption: `Esse é o ${PRODUCT.label}.`,
    });
    expect(environment.sendProductPhotos).toHaveBeenNthCalledWith(2, {
      productId: secondProduct.productId,
      variantId: 'variant-red',
      max: 1,
      caption: `Esse é o ${secondProduct.label}.`,
    });
    expect(environment.recordLineup).toHaveBeenCalledWith(2);
  });

  it('passes the lineup intro until a photo send succeeds', async () => {
    const secondProduct = {
      ...PRODUCT,
      productId: 'product-ztx-lite',
      label: 'Zenthor ZTX Lite',
    };
    const thirdProduct = {
      ...PRODUCT,
      productId: 'product-ztr',
      label: 'Zenthor ZTR',
    };
    const inventory = [PRODUCT, secondProduct, thirdProduct];
    const environment = makeEnvironment(inventory);
    vi.mocked(environment.sendProductPhotos).mockResolvedValueOnce({
      error: 'no_photos',
    });
    const intro = 'Trabalhamos atualmente com 3 modelos.';

    const result = await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      inventory,
      makeContact(),
      { lineupIntro: intro },
    );

    expect(result.result).toEqual({
      sent: 2,
      models: [secondProduct.label, thirdProduct.label],
      intro: true,
    });
    expect(environment.sendProductPhotos).toHaveBeenNthCalledWith(1, {
      productId: PRODUCT.productId,
      variantId: 'variant-red',
      max: 1,
      caption: `Esse é o ${PRODUCT.label}.`,
      intro,
    });
    expect(environment.sendProductPhotos).toHaveBeenNthCalledWith(2, {
      productId: secondProduct.productId,
      variantId: 'variant-red',
      max: 1,
      caption: `Esse é o ${secondProduct.label}.`,
      intro,
    });
    expect(environment.sendProductPhotos).toHaveBeenNthCalledWith(3, {
      productId: thirdProduct.productId,
      variantId: 'variant-red',
      max: 1,
      caption: `Esse é o ${thirdProduct.label}.`,
      intro: null,
    });
  });

  it('uses an in-stock color variant for a model whose first color is sold out', async () => {
    const product = {
      ...PRODUCT,
      colors: [
        { variantId: 'variant-red', color: 'Vermelha', quantity: 0 },
        { variantId: 'variant-blue', color: 'Azul', quantity: 2 },
      ],
    };
    const environment = makeEnvironment([product]);

    await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      [product],
    );

    expect(environment.sendProductPhotos).toHaveBeenCalledWith({
      productId: product.productId,
      variantId: 'variant-blue',
      max: 1,
      caption: `Esse é o ${product.label}.`,
    });
  });

  it('blocks a repeated lineup unless the customer requested it this turn', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact(),
      { lineupShown: true, lineupRequested: false },
    );

    expect(result.result).toEqual({ error: 'already_shown' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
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
    const intro = 'Trabalhamos atualmente com 1 modelo.';
    const result = await executeToolCall(
      toolCall('send_lineup', {}),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact(),
      { lineupIntro: intro },
    );

    expect(result.result).toEqual({ sent: 0, models: [] });
    expect(environment.sendProductPhotos).toHaveBeenCalledWith(
      expect.objectContaining({ intro }),
    );
    expect(result.refreshInventory).toBeUndefined();
    expect(environment.recordLineup).not.toHaveBeenCalled();
  });

  it('accepts the new disqualification reasons in handoff tool calls', async () => {
    const result = await executeToolCall(
      toolCall('handoff', {
        reason: 'wrong_number',
        qualification_complete: false,
        question: null,
      }),
      makeEnvironment(),
      makeConfig(),
      [PRODUCT],
    );

    expect(result.handoff).toEqual({
      reason: 'wrong_number',
      qualificationComplete: false,
      question: null,
      source: 'tool',
    });
  });

  it('allows visits for configured cities and hands off after scheduling', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: PRODUCT.label,
        city: null,
        in_goiania: null,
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
      question: null,
      source: 'visit_scheduled',
    });
  });

  it('allows a visit outside the configured cities when the contact can be in Goiânia', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
        city: null,
        in_goiania: null,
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
        city: null,
        in_goiania: null,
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
      city: null,
      in_goiania: null,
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

  it('uses a city provided with the visit tool call', async () => {
    const updatedContact = makeContact({ city: 'Goiânia' });
    const environment = makeEnvironment([PRODUCT], updatedContact);
    const order: string[] = [];
    vi.mocked(environment.updateContact).mockImplementation(async () => {
      order.push('update');
      return updatedContact;
    });
    vi.mocked(environment.scheduleVisit).mockImplementation(
      async ({ startsAt }) => {
        order.push('schedule');
        return { visitId: 'visit-1', startsAt };
      },
    );

    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
        city: 'Goiânia',
        in_goiania: null,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact(),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
    expect(result.contact).toEqual(updatedContact);
    expect(environment.updateContact).toHaveBeenCalledWith({
      city: 'Goiânia',
    });
    expect(order).toEqual(['update', 'schedule']);
  });

  it('uses same-turn Goiânia availability for a customer in another city', async () => {
    const updatedContact = makeContact({
      city: 'Anápolis',
      inGoiania: true,
    });
    const environment = makeEnvironment([PRODUCT], updatedContact);
    const order: string[] = [];
    vi.mocked(environment.updateContact).mockImplementation(async () => {
      order.push('update');
      return updatedContact;
    });
    vi.mocked(environment.scheduleVisit).mockImplementation(
      async ({ startsAt }) => {
        order.push('schedule');
        return { visitId: 'visit-1', startsAt };
      },
    );

    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
        city: 'Anápolis',
        in_goiania: true,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      makeContact(),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
    expect(result.contact).toEqual(updatedContact);
    expect(environment.updateContact).toHaveBeenCalledWith({
      city: 'Anápolis',
      inGoiania: true,
    });
    expect(order).toEqual(['update', 'schedule']);
  });

  it('does not hand off successful visits when that setting is disabled', async () => {
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
        city: null,
        in_goiania: null,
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
        const schema = tool.parameters as {
          additionalProperties?: boolean;
          properties?: Record<string, unknown>;
          required?: string[];
        };
        return (
          schema.additionalProperties === false &&
          Object.keys(schema.properties ?? {}).every((property) =>
            schema.required?.includes(property),
          )
        );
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
    const scheduleVisit = TOOL_DEFINITIONS.find(
      (tool) => tool.name === 'schedule_visit',
    );
    expect(scheduleVisit?.parameters).toMatchObject({
      required: ['starts_at', 'model', 'city', 'in_goiania'],
      properties: {
        city: { type: ['string', 'null'] },
        in_goiania: { type: ['boolean', 'null'] },
      },
    });
    const handoff = TOOL_DEFINITIONS.find((tool) => tool.name === 'handoff');
    expect(handoff?.parameters).toMatchObject({
      required: ['reason', 'qualification_complete', 'question'],
      properties: {
        question: { type: ['string', 'null'] },
        reason: {
          enum: [
            'price_question',
            'human_request',
            'negotiation',
            'financing',
            'wrong_number',
            'spam',
            'no_interest',
            'just_curious',
            'resale',
            'cannot_answer',
            'other_city',
            'qualified',
            'visit_scheduled',
            'other',
            'workshop',
          ],
        },
      },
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

  it('puts a strict plan before messages and slots in the v2 response schema', () => {
    const plan = {
      customer_wants: 'ver modelos',
      open_customer_questions: [],
      goal_now: 'show',
      ask_slot: null,
      ask_style: null,
      faq_used: null,
      why: 'O cliente pediu opções.',
    };
    const valid = {
      plan,
      messages: ['Vou te mostrar.'],
      slots: EMPTY_SLOTS,
    };

    expect(Object.keys(AGENT_RESPONSE_SCHEMA_V2.properties)).toEqual([
      'plan',
      'messages',
      'slots',
    ]);
    expect(AGENT_RESPONSE_ZOD_SCHEMA_V2.safeParse(valid).success).toBe(true);
    expect(
      AGENT_RESPONSE_ZOD_SCHEMA_V2.safeParse({
        ...valid,
        plan: { ...plan, unexpected: true },
      }).success,
    ).toBe(false);
  });
});
