import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { updateSession } = vi.hoisted(() => ({
  updateSession: vi.fn(),
}));

vi.mock('./lib/supabase/middleware', () => ({ updateSession }));

import { middleware } from './middleware';

describe('middleware', () => {
  beforeEach(() => {
    updateSession.mockReset();
  });

  it('bypasses session lookup for the health route', async () => {
    const response = await middleware(
      new NextRequest('http://localhost/api/health'),
    );

    expect(updateSession).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
  });
});
