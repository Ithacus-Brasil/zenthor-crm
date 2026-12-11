const INTERNAL_ORIGIN = 'http://internal.invalid';

export function safeNextPath(next: string | null | undefined): string {
  if (!next?.startsWith('/')) {
    return '/';
  }

  try {
    const url = new URL(next, INTERNAL_ORIGIN);
    if (url.origin !== INTERNAL_ORIGIN) {
      return '/';
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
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
    return '/';
  }

  return null;
}
