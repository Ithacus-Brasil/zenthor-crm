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
    expect(prompt).toContain('Não informe preços nem valores.');
    expect(inventoryResult.result).toEqual([
      {
        model: PRODUCT.label,
        specs: PRODUCT.specs,
        colors: [{ color: 'Vermelha', quantity: 2 }],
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
        model: 'Zenthor Yá',
        specs: PRODUCT.specs,
        colors: [{ color: 'Amarela', quantity: 1 }],
      },
    ]);
  });

  it('includes the price but no identifiers when price disclosure is enabled', async () => {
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

  it('resolves exact labels to in-stock variants and refreshes inventory after success', async () => {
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
    const unknownVariant = await executeToolCall(
      toolCall('send_product_photos', {
        model: PRODUCT.label,
        color: 'Inexistente',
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

  it('matches model and color labels without case or accent differences', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: ' zéntHOr   ztx pró ',
        color: 'vermélha',
        max: 2,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ sent: 1 });
    expect(environment.sendProductPhotos).toHaveBeenCalledWith({
      productId: PRODUCT.productId,
      variantId: 'variant-red',
      max: 2,
    });
  });

  it('matches a model after removing its brand prefix', async () => {
    const product = { ...PRODUCT, label: 'Zenthor ZTX' };
    const environment = makeEnvironment([product]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: 'ZTX',
        color: 'Vermelha',
        max: 2,
      }),
      environment,
      makeConfig(),
      [product],
    );

    expect(result.result).toEqual({ sent: 1 });
    expect(environment.sendProductPhotos).toHaveBeenCalledWith({
      productId: PRODUCT.productId,
      variantId: 'variant-red',
      max: 2,
    });
  });

  it('matches a unique substring of a model label', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: 'TX Pro',
        color: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ sent: 1 });
    expect(environment.sendProductPhotos).toHaveBeenCalledWith({
      productId: PRODUCT.productId,
      variantId: null,
      max: 2,
    });
  });

  it('returns unknown_product for an ambiguous model substring', async () => {
    const inventory = [
      { ...PRODUCT, label: 'Zenthor ZTX Pro' },
      {
        ...PRODUCT,
        productId: 'product-ztx-classic',
        label: 'Zenthor ZTX Classic',
        colors: [
          { variantId: 'variant-classic', color: 'Vermelha', quantity: 2 },
        ],
      },
    ];
    const environment = makeEnvironment(inventory);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: 'ZTX',
        color: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      inventory,
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('reports unknown_product for an unknown product photo request', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: 'Modelo inexistente',
        color: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('reports out_of_stock for an exact label outside offerable inventory', async () => {
    const unavailableProduct = {
      ...PRODUCT,
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const environment = makeEnvironment([unavailableProduct]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: PRODUCT.label,
        color: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      [unavailableProduct],
    );

    expect(result.result).toEqual({ error: 'out_of_stock' });
    expect(environment.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('keeps an exact sold-out label from resolving to a similar in-stock model', async () => {
    const soldOutProduct = {
      ...PRODUCT,
      label: 'Zenthor ZTX',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const inStockProduct = {
      ...PRODUCT,
      productId: 'product-ztx-pro',
      label: 'Zenthor ZTX Pro',
      colors: [
        { variantId: 'variant-ztx-pro', color: 'Vermelha', quantity: 1 },
      ],
    };
    const inventory = [soldOutProduct, inStockProduct];
    const environment = makeEnvironment(inventory);
    const soldOutResult = await executeToolCall(
      toolCall('send_product_photos', {
        model: 'Zenthor ZTX',
        color: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      inventory,
    );
    const inStockResult = await executeToolCall(
      toolCall('send_product_photos', {
        model: 'ZTX Pro',
        color: null,
        max: 2,
      }),
      environment,
      makeConfig(),
      inventory,
    );

    expect(soldOutResult.result).toEqual({ error: 'out_of_stock' });
    expect(inStockResult.result).toEqual({ sent: 1 });
    expect(environment.sendProductPhotos).toHaveBeenCalledOnce();
    expect(environment.sendProductPhotos).toHaveBeenCalledWith({
      productId: 'product-ztx-pro',
      variantId: null,
      max: 2,
    });
  });

  it('keeps out_of_stock for a known zero-stock variant', async () => {
    const environment = makeEnvironment([PRODUCT]);
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: PRODUCT.label,
        color: 'Azul',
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
        model_interest: 'Modelo inexistente',
      }),
      environment,
      makeConfig(),
      [PRODUCT],
    );

    expect(result.result).toEqual({ error: 'unknown_product' });
    expect(environment.updateContact).not.toHaveBeenCalled();
  });

  it('resolves a model-interest label to the environment product id', async () => {
    const product = { ...PRODUCT, label: 'Zenthor ZTX' };
    const environment = makeEnvironment([product]);
    await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: 'Zenthor ZTX',
      }),
      environment,
      makeConfig(),
      [product],
      ['quero a ztx'],
    );

    expect(environment.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: product.productId,
    });
  });

  it('rejects a model interest not mentioned by the customer but saves name and city', async () => {
    const updatedContact = makeContact({
      name: 'Paulo',
      city: 'Anápolis',
    });
    const environment = makeEnvironment([PRODUCT], updatedContact);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: 'Paulo',
        city: 'Anápolis',
        model_interest: 'ZTX',
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      ['Paulo, Anápolis'],
    );

    expect(result.result).toEqual({ error: 'not_said_by_customer' });
    expect(environment.updateContact).toHaveBeenCalledWith({
      name: 'Paulo',
      city: 'Anápolis',
    });
    expect(result.contact).toEqual(updatedContact);
  });

  it('accepts accented and uppercase mentions of the brand-stripped model name', async () => {
    const product = { ...PRODUCT, label: 'Zenthor Élan' };
    const environment = makeEnvironment([product]);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: 'Elan',
      }),
      environment,
      makeConfig(),
      [product],
      ['Quero o ÉLAN'],
    );

    expect(result.result).toEqual(makeContact());
    expect(environment.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: product.productId,
    });
  });

  it('removes a multiword brand before matching a model mention', async () => {
    const product = {
      ...PRODUCT,
      brand: 'Zen Thor',
      label: 'Zen Thor ZTX',
    };
    const environment = makeEnvironment([product]);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: product.label,
      }),
      environment,
      makeConfig(),
      [product],
      ['quero a ztx'],
    );

    expect(result.result).toEqual(makeContact());
    expect(environment.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: product.productId,
    });
  });

  it('uses the full model phrase to distinguish products that share a first token', async () => {
    const ztx = {
      ...PRODUCT,
      label: 'Zenthor ZTX',
      productId: 'product-ztx',
    };
    const ztxPro = {
      ...PRODUCT,
      label: 'Zenthor ZTX Pro',
      productId: 'product-ztx-pro',
    };
    const inventory = [ztx, ztxPro];
    const ztxEnvironment = makeEnvironment(inventory);
    const ztxResult = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: ztx.label,
      }),
      ztxEnvironment,
      makeConfig(),
      inventory,
      ['quero a ztx'],
    );
    const ambiguousEnvironment = makeEnvironment(inventory);
    const ambiguousResult = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: ztxPro.label,
      }),
      ambiguousEnvironment,
      makeConfig(),
      inventory,
      ['quero a ztx'],
    );
    const ztxProEnvironment = makeEnvironment(inventory);
    const ztxProResult = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: ztxPro.label,
      }),
      ztxProEnvironment,
      makeConfig(),
      inventory,
      ['quero a ztx pro'],
    );

    expect(ztxResult.result).toEqual(makeContact());
    expect(ztxEnvironment.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: ztx.productId,
    });
    expect(ambiguousResult.result).toEqual({ error: 'not_said_by_customer' });
    expect(ambiguousEnvironment.updateContact).toHaveBeenCalledWith({});
    expect(ztxProResult.result).toEqual(makeContact());
    expect(ztxProEnvironment.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: ztxPro.productId,
    });
  });

  it('matches a model phrase ending in punctuation', async () => {
    const ztx = {
      ...PRODUCT,
      label: 'Zenthor ZTX',
      productId: 'product-ztx',
    };
    const ztxProPlus = {
      ...PRODUCT,
      label: 'Zenthor ZTX Pro+',
      productId: 'product-ztx-pro-plus',
    };
    const inventory = [ztx, ztxProPlus];
    const environment = makeEnvironment(inventory);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: ztxProPlus.label,
      }),
      environment,
      makeConfig(),
      inventory,
      ['quero a ztx pro+'],
    );

    expect(result.result).toEqual(makeContact());
    expect(environment.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: ztxProPlus.productId,
    });
  });

  it('requires the distinctive model token to match a whole word', async () => {
    const product = { ...PRODUCT, label: 'Zenthor ZTX' };
    const environment = makeEnvironment([product]);
    const result = await executeToolCall(
      toolCall('update_contact', {
        name: null,
        city: null,
        model_interest: 'ZTX',
      }),
      environment,
      makeConfig(),
      [product],
      ['Quero o ztxpro'],
    );

    expect(result.result).toEqual({ error: 'not_said_by_customer' });
    expect(environment.updateContact).toHaveBeenCalledWith({});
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
        model_interest: PRODUCT.label,
      }),
      environment,
      makeConfig(),
      [unavailableProduct],
    );

    expect(result.result).toEqual({ error: 'out_of_stock' });
    expect(environment.updateContact).not.toHaveBeenCalled();
  });

  it('rejects invalid tool arguments without calling the environment', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('send_product_photos', {
        model: PRODUCT.label,
        color: null,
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
        model_interest: null,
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

  it.each([' Não informado ', 'NAO INFORMADA', 'Desconhecido', '  '])(
    'leaves contact fields unchanged for placeholder %s',
    async (value) => {
      const contact = makeContact({ name: 'Paulo', city: 'Goiânia' });
      const environment = makeEnvironment([PRODUCT], contact);
      const result = await executeToolCall(
        toolCall('update_contact', {
          name: value,
          city: value,
          model_interest: null,
        }),
        environment,
        makeConfig(),
        [PRODUCT],
      );

      expect(environment.updateContact).toHaveBeenCalledWith({});
      expect(result.contact).toEqual(contact);
    },
  );

  it('validates visit products and records handoff requests without executing handoff', async () => {
    const environment = makeEnvironment();
    const contact = makeContact({
      name: 'Paulo',
      city: 'goiania',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const scheduled = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: PRODUCT.label,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      [],
      contact,
    );
    const invalidVisit = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00',
        model: PRODUCT.label,
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      [],
      contact,
    );
    const unknownModelVisit = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: 'Modelo inexistente',
      }),
      environment,
      makeConfig(),
      [PRODUCT],
      [],
      contact,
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
    expect(scheduled.handoff).toEqual({
      reason: 'visit_scheduled',
      qualificationComplete: true,
      source: 'visit_scheduled',
    });
    expect(invalidVisit.result).toEqual({ error: 'invalid_arguments' });
    expect(unknownModelVisit.result).toEqual({ error: 'unknown_product' });
    expect(environment.scheduleVisit).toHaveBeenCalledTimes(1);
    expect(environment.scheduleVisit).toHaveBeenCalledWith({
      startsAt: '2026-12-18T10:00:00-03:00',
      productId: PRODUCT.productId,
    });
    expect(handoff.result).toEqual({ ok: true });
    expect(handoff.handoff).toEqual({
      reason: 'human_request',
      qualificationComplete: false,
      source: 'tool',
    });
  });

  it('rejects visits for missing or unconfigured cities without calling the environment', async () => {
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
      [],
      makeContact(),
    );
    const otherCity = await executeToolCall(
      toolCall('schedule_visit', args),
      environment,
      makeConfig(),
      [PRODUCT],
      [],
      makeContact({ city: 'Anápolis' }),
    );

    expect(cityUnknown.result).toEqual({ error: 'city_unknown' });
    expect(otherCity.result).toEqual({ error: 'other_city' });
    expect(environment.scheduleVisit).not.toHaveBeenCalled();
  });

  it('does not hand off a successful visit when the setting is disabled', async () => {
    const environment = makeEnvironment();
    const result = await executeToolCall(
      toolCall('schedule_visit', {
        starts_at: '2026-12-18T10:00:00-03:00',
        model: null,
      }),
      environment,
      makeConfig({ handoff_on_visit_scheduled: false }),
      [PRODUCT],
      [],
      makeContact({ city: 'Goiânia' }),
    );

    expect(result.result).toEqual({
      visitId: 'visit-1',
      startsAt: '2026-12-18T10:00:00-03:00',
    });
    expect(result.handoff).toBeUndefined();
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

    const schemaFor = (name: string) =>
      TOOL_DEFINITIONS.find((tool) => tool.name === name)?.parameters as {
        properties: Record<string, { description?: string }>;
      };
    const modelDescription =
      'Nome do modelo exatamente como aparece em "Estoque disponível".';
    const colorDescription =
      'Cor exatamente como aparece em "Estoque disponível", ou null para todas.';
    const photoSchema = schemaFor('send_product_photos');
    const contactSchema = schemaFor('update_contact');
    const visitSchema = schemaFor('schedule_visit');
    const inventorySchema = schemaFor('get_inventory');

    expect(Object.keys(photoSchema.properties)).toEqual([
      'model',
      'color',
      'max',
    ]);
    expect(photoSchema.properties.model?.description).toBe(modelDescription);
    expect(photoSchema.properties.color?.description).toBe(colorDescription);
    expect(contactSchema.properties.model_interest?.description).toBe(
      modelDescription,
    );
    expect(visitSchema.properties.model?.description).toBe(modelDescription);
    expect(inventorySchema.properties.model?.description).toBe(
      modelDescription,
    );
  });
});
