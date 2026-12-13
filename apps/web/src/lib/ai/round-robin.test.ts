import { describe, expect, it, vi } from 'vitest';
import { selectNextRoundRobinSeller } from './round-robin';

vi.mock('server-only', () => ({}));

const profiles = [
  { id: 'seller-1', full_name: 'Ana', rr_order: 1 },
  { id: 'seller-2', full_name: 'Bruno', rr_order: 2 },
  { id: 'seller-3', full_name: 'Caio', rr_order: 3 },
];

describe('selectNextRoundRobinSeller', () => {
  it('advances after the last seller and wraps to the first', () => {
    expect(selectNextRoundRobinSeller(profiles, 'seller-2')).toEqual({
      id: 'seller-3',
      name: 'Caio',
    });
    expect(selectNextRoundRobinSeller(profiles, 'seller-3')).toEqual({
      id: 'seller-1',
      name: 'Ana',
    });
  });

  it('starts with the first seller when the last user is missing', () => {
    expect(selectNextRoundRobinSeller(profiles, 'removed-seller')).toEqual({
      id: 'seller-1',
      name: 'Ana',
    });
    expect(selectNextRoundRobinSeller(profiles, null)).toEqual({
      id: 'seller-1',
      name: 'Ana',
    });
  });

  it('returns null for an empty pool', () => {
    expect(selectNextRoundRobinSeller([], null)).toBeNull();
  });
});
