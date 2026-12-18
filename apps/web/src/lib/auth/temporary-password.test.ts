import { beforeEach, describe, expect, it, vi } from 'vitest';

const { randomInt } = vi.hoisted(() => ({
  randomInt: vi.fn((max: number) => (max > 0 ? 0 : 0)),
}));

vi.mock('node:crypto', () => ({ randomInt }));

import { generateTemporaryPassword } from './temporary-password';

describe('generateTemporaryPassword', () => {
  beforeEach(() => {
    randomInt.mockClear();
    randomInt.mockImplementation((max) => (max > 0 ? 0 : 0));
  });

  it('returns three four-character groups with the required password minimum', () => {
    const password = generateTemporaryPassword();
    const groups = password.split('-');
    const ungrouped = groups.join('');

    expect(groups).toHaveLength(3);
    expect(groups.every((group) => group.length === 4)).toBe(true);
    expect(ungrouped.length).toBeGreaterThanOrEqual(12);
    expect(ungrouped).toMatch(/[a-z]/);
    expect(ungrouped).toMatch(/[A-Z]/);
    expect(ungrouped).toMatch(/[2-9]/);
  });

  it('uses only the unambiguous alphabet and cryptographic randomInt', () => {
    const password = generateTemporaryPassword();
    const allowed =
      'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-';

    expect(
      Array.from(password).every((character) => allowed.includes(character)),
    ).toBe(true);
    expect(randomInt).toHaveBeenCalled();
  });
});
