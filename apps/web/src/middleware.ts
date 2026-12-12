import { NextRequest, NextResponse } from 'next/server';
import { resolveAuthRedirect } from './lib/auth/redirect';
import { updateSession } from './lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/health') {
    return NextResponse.next();
  }

  const session = await updateSession(request);
  let isActive = false;

  if (session.user) {
    const { data: profile } = await session.supabase
      .from('profiles')
      .select('active')
      .eq('id', session.user.id)
      .maybeSingle();

    isActive = profile?.active === true;
  }

  const redirectPath = resolveAuthRedirect({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    isAuthenticated: session.user !== null,
    isActive,
  });

  if (!redirectPath) {
    return session.response;
  }

  if (session.user && !isActive) {
    await session.supabase.auth.signOut();
  }

  const redirectResponse = NextResponse.redirect(
    new URL(redirectPath, request.url),
  );
  session.response.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });

  return redirectResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
};
