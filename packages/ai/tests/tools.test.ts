import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/prompt.js';
import { executeToolCall, TOOL_DEFINITIONS } from '../src/tools.js';
import type { ToolCall } from '../src/provider.js';
import {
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
  it('never offers zero-stock colors in the prompt or inventory tool and rejects photo sends', async () => {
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
        product_id: PRODUCT.productId,
        variant_id: 'variant-blue',
        max: 2,
      }),
      environment,
      config,
      [PRODUCT],
    );

    expect(prompt).toContain('Vermelha (2)');
    expect(prompt).not.toContain('Azul (0)');
    expect(prompt).not.toContain('R$ 12.500');
    expect(prompt).toContain('Não informe preços nem valores.');
    expect(inventoryResult.result).toEqual([
      {
        ...PRODUCT,
        colors: [{ variantId: 'variant-red', color: 'Vermelha', quantity: 2 }],
        price: null,
      },
    ]);
    expect(photoResult.result).toEqual({ error: 'out_of_stock' });
    expect(photoResult.refreshInventory).toBeUndefined();
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('filters inventory labels case- and accent-insensitively and hides prices', async () => {
    const environment = makeEnvironment([
      {
        ...PRODUCT,
        label: 'Zenthor ZTX Pro',
        colors: [{ variantId: 'variant-red', color: 'Vermelha', quantity: 1 }],
      },
      {
        ...PRODUCT,
        productId: 'product-y',
        label: 'Zenthor Yá',
        colors: [
          { variantId: 'variant-yellow', color: 'Amarela', quantity: 1 },
        ],
      },
    ]);
    const result = await executeToolCall(
      toolCall('get_inventory', { model: 'ya' }),
      environment,
      makeConfig(),
      await environment.getInventory(),
    );

    expect(result.result).toEqual([
      {
        productId: 'product-y',
        label: 'Zenthor Yá',
        price: null,
        specs: PRODUCT.specs,
        colors: [
          {
            variantId: 'variant-yellow',
            color: 'Amarela',
            quantity: 1,
          },
        ],
      },
    ]);
  });

  it('sends photos only for known in-stock variants and refreshes inventory after success', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        product_id: PRODUCT.productId,
        variant_id: 'variant-red',
        max: 3,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );
    const unknownVariant = await executeToolCall(
      toolCall('send_product_photos', {
        product_id: PRODUCT.productId,
        variant_id: 'variant-unknown',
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
    expect(unknownVariant.result).toEqual({ error: 'unknown_product' });
    expect(environment.sendProductPhotos).toHaveBeenCalledTimes(1);
  });

  it('reports unknown_product for an unknown product photo request', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        product_id: 'unknown-product',
        variant_id: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('reports unknown_product for a product outside offerable inventory', async () => {
    const unavailableProduct = {
      ...PRODUCT,
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const environment = makeEnvironment([unavailableProduct]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        product_id: PRODUCT.productId,
        variant_id: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      [unavailableProduct],
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('keeps out_of_stock for a known zero-stock variant', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        product_id: PRODUCT.productId,
        variant_id: 'variant-blue',
        max: 2,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'out_of_stock' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('returns unknown_product for model interests outside offerable inventory', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest_product_id: 'unknown-product',
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.updateContact).not.toHaveBeenCalled();
  });

  it('rejects model interest in a known product without offerable stock', async () => {
    const unavailableProduct = {
      ...PRODUCT,
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const environment = makeEnvironment([unavailableProduct]);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest_product_id: PRODUCT.productId,
      }),
      environment,
      makeConfig(),
      [unavailableProduct],
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.updateContact).not.toHaveBeenCalled();
  });

  it('rejects invalid tool arguments without calling the environment', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        product_id: PRODUCT.productId,
        variant_id: null,
        max: 10,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'invalid_arguments' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('trims and caps contact fields while leaving null values unchanged', async () => {
    const environment = makeEnvironment();
    const name = ` ${'N'.repeat(85)} `;
    const city = ` ${'C'.repeat(70)} `;
    const result = await executeToolCall(
      toolCall('update_contact', {
        name,
        city,
        model_interest_product_id: null,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(environment.updateContact).toHaveBeenCalledWith({
      name: 'N'.repeat(80),
      city: 'C'.repeat(60),
    });
    expect(result.contact).toEqual(makeContact());
  });

  it('validates visit products and records handoff requests without executing handoff', async () => {
    const environment = makeEnvironment();
    const scheduled = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        product_id: PRODUCT.productId,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );
    const invalidVisit = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00',
        product_id: 'unknown-product',
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );
    const handoff = await executeToolCall(
      toolCall('handoff', {
        reason: 'human_request',
        qualification_complete: false,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(scheduled.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
    expect(invalidVisit.result).toEqual({ error: 'invalid_arguments' });
    expect(environment.scheduleVisit).toHaveBeenCalledTimes(1);
    expect(handoff.result).toEqual({ ok: true });
    expect(handoff.handoff).toEqual({
      reason: 'human_request',
      qualificationComplete: false,
      source: 'tool',
    });
  });

  it('sends the catalog through the environment port', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('send_catalog', {}),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ sent: 1 });
    expect(environment.sendCatalog).toHaveBeenCalledOnce();
  });

  it('copies the strict function descriptions and schemas verbatim', () => {
    expect(TOOL_DEFINITIONS.map((tool) => tool.description)).toEqual([
      'Consulta modelos e cores com estoque. Use antes de falar de disponibilidade.',
      'Envia fotos de um modelo ao cliente. Use poucas fotos por vez.',
      'Envia o catálogo da loja quando o cliente pedir o catálogo.',
      'Salva nome, cidade ou modelo de interesse informados pelo cliente.',
      'Agenda uma visita à loja depois que o cliente confirmar dia e horário.',
      'Passa a conversa para um vendedor.',
    ]);
    expect(
      TOOL_DEFINITIONS.every((tool) => {
        const schema = tool.parameters as { additionalProperties?: boolean };
        return schema.additionalProperties === false;
      }),
    ).toBe(true);
  });
});
