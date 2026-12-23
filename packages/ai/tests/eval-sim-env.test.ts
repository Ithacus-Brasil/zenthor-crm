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
});
