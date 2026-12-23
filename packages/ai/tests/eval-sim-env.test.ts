import { describe, expect, it } from 'vitest';
import { createSimulationEnvironment } from '../eval/sim-env.js';
import { makeConfig, makeContact, PRODUCT, TEST_NOW } from './fixtures.js';

describe('eval simulation environment', () => {
  it('clears the profile-name flag when saving the same name', async () => {
    const environment = createSimulationEnvironment({
      inventory: [PRODUCT],
      photoCounts: new Map(),
      contact: makeContact({
        name: 'ATHOS',
        nameFromProfile: true,
      }),
      config: makeConfig(),
      products: [PRODUCT],
      now: TEST_NOW,
    });

    await environment.updateContact({ name: 'ATHOS' });

    expect(environment.getContact()).toMatchObject({
      name: 'ATHOS',
      nameFromProfile: false,
    });
  });

  it('records the intro before photos in eval transcripts', async () => {
    const environment = createSimulationEnvironment({
      inventory: [PRODUCT],
      photoCounts: new Map([[`${PRODUCT.productId}:variant-red`, 1]]),
      contact: makeContact(),
      config: makeConfig(),
      products: [PRODUCT],
      now: TEST_NOW,
    });
    const intro = 'Trabalhamos atualmente com 1 modelo.';

    await expect(
      environment.sendProductPhotos({
        productId: PRODUCT.productId,
        variantId: 'variant-red',
        max: 1,
        caption: 'Esse é o Zenthor ZTX.',
        intro,
      }),
    ).resolves.toEqual({ sent: 1 });

    expect(environment.events).toEqual([
      { kind: 'intro', text: intro },
      {
        kind: 'photos',
        label: PRODUCT.label,
        color: 'Vermelha',
        caption: 'Esse é o Zenthor ZTX.',
        sent: 1,
      },
    ]);
  });
});
