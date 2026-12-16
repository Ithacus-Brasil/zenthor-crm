import { describe, expect, it, vi } from 'vitest';
import DesignPage from './page';

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

describe('/dev/design', () => {
  it('redirects to /dev/ui', () => {
    expect(() => DesignPage()).toThrow('NEXT_REDIRECT');
    expect(mocks.redirect).toHaveBeenCalledWith('/dev/ui');
  });
});
