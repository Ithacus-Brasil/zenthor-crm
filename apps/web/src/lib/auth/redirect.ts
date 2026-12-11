export function safeNextPath(next: string | null | undefined): string {
  if (
    next?.startsWith('/') &&
    !next.startsWith('//') &&
    !next.startsWith('/\\')
  ) {
    return next;
  }

  return '/';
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
