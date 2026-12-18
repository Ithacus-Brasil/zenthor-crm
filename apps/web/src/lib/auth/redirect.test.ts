import { describe, expect, it } from 'vitest';
import { resolveAuthRedirect, safeNextPath } from './redirect';

describe('safeNextPath', () => {
  it.each([
    null,
    undefined,
    '',
    'https://example.com',
    '//example.com',
    '/\\example.com',
    '/\t/example.com',
    '/\n/example.com',
    '/\\/example.com',
  ])('returns the home path for unsafe input %s', (next) => {
    expect(safeNextPath(next)).toBe('/conversas');
  });

  it('uses the new landing route when the root path is requested', () => {
    expect(safeNextPath('/')).toBe('/conversas');
  });

  it.each(['/tarefas', '/contacts', '/contacts?page=2'])(
    'accepts the local path %s',
    (next) => {
      expect(safeNextPath(next)).toBe(next);
    },
  );
});

describe('resolveAuthRedirect', () => {
  it('sends unauthenticated users to login with the requested path and query', () => {
    expect(
      resolveAuthRedirect({
        pathname: '/contacts',
        search: '?page=2&sort=new',
        isAuthenticated: false,
        isActive: false,
      }),
    ).toBe('/login?next=%2Fcontacts%3Fpage%3D2%26sort%3Dnew');
  });

  it('allows unauthenticated users to view the login page', () => {
    expect(
      resolveAuthRedirect({
        pathname: '/login',
        search: '',
        isAuthenticated: false,
        isActive: false,
      }),
    ).toBeNull();
  });

  it('sends inactive authenticated users to the inactive error', () => {
    expect(
      resolveAuthRedirect({
        pathname: '/contacts',
        search: '',
        isAuthenticated: true,
        isActive: false,
      }),
    ).toBe('/login?error=inactive');
  });

  it('sends active users away from login', () => {
    expect(
      resolveAuthRedirect({
        pathname: '/login',
        search: '',
        isAuthenticated: true,
        isActive: true,
      }),
    ).toBe('/conversas');
  });

  it('does not redirect active users on protected paths', () => {
    expect(
      resolveAuthRedirect({
        pathname: '/contacts',
        search: '',
        isAuthenticated: true,
        isActive: true,
      }),
    ).toBeNull();
  });
});
