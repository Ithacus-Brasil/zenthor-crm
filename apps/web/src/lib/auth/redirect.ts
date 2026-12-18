const INTERNAL_ORIGIN = 'http://internal.invalid';
const DEFAULT_POST_LOGIN_PATH = '/conversas';

export function safeNextPath(next: string | null | undefined): string {
  if (!next?.startsWith('/')) {
    return DEFAULT_POST_LOGIN_PATH;
  }

  try {
    const url = new URL(next, INTERNAL_ORIGIN);
    if (url.origin !== INTERNAL_ORIGIN) {
      return DEFAULT_POST_LOGIN_PATH;
    }
    const pathname =
      url.pathname === '/' ? DEFAULT_POST_LOGIN_PATH : url.pathname;
    return `${pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_POST_LOGIN_PATH;
  }
}

type AuthRedirectInput = {
  pathname: string;
  search: string;
  isAuthenticated: boolean;
  isActive: boolean;
};

export function resolveAuthRedirect({
  pathname,
  search,
  isAuthenticated,
  isActive,
}: AuthRedirectInput): string | null {
  if (isAuthenticated && !isActive) {
    return '/login?error=inactive';
  }

  if (!isAuthenticated && pathname !== '/login') {
    return `/login?next=${encodeURIComponent(`${pathname}${search}`)}`;
  }

  if (isAuthenticated && pathname === '/login') {
    return '/conversas';
  }

  return null;
}
