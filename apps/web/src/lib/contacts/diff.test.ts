import { describe, expect, it } from 'vitest';
import { diffContactUpdates } from './diff';
import type { ContactEditInput, ContactOriginalValues } from './schemas';

const original: ContactOriginalValues = {
  name: 'Maria',
  phone_e164: '+5562999990000',
  city: 'Goiânia',
  model_interest_id: null,
  source_type: null,
  source_detail_id: null,
  notes: null,
  opt_out: false,
};

const submitted: ContactEditInput = {
  name: 'Maria',
  phone: '+5562999990000',
  city: 'Anápolis',
  model_interest_id: null,
  source_type: null,
  source_detail_id: null,
  notes: null,
  opt_out: false,
};

describe('diffContactUpdates', () => {
  it('updates only fields changed from the rendered values', () => {
    expect(diffContactUpdates(original, submitted)).toEqual({
      city: 'Anápolis',
    });
  });

  it('includes opt-out only when it differs from the rendered value', () => {
    expect(
      diffContactUpdates(original, { ...submitted, opt_out: true }),
    ).toEqual({ city: 'Anápolis', opt_out: true });
  });
});
