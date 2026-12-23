import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          const isProduction = process.env.NODE_ENV === 'production';
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, {
              ...options,
              secure: isProduction,
              sameSite: 'lax',
            })
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Public routes
  if (pathname === '/login' || pathname.startsWith('/api/auth')) {
    if (user && pathname === '/login') {
      // Check role to redirect to correct dashboard
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      const isAdmin = profile?.role === 'admin' || profile?.role === 'principal';
      return NextResponse.redirect(new URL(isAdmin ? '/admin/status' : '/teacher', request.url));
    }
    return supabaseResponse;
  }

  // Protected routes - redirect to login if not authenticated
  if (!user) {
    const redirectUrl = new URL('/login', request.url);
    redirectUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // Role-based route protection
  // Allow /scan for everyone (principals use it for observation visits)
  if (pathname.startsWith('/scan')) {
    return supabaseResponse;
  }

  if (pathname.startsWith('/admin') || pathname.startsWith('/teacher') || pathname.startsWith('/principal') || pathname === '/') {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    const isAdmin = profile?.role === 'admin' || profile?.role === 'principal';

    // Admin/Principal trying to access teacher routes → redirect to admin
    if (isAdmin && (pathname.startsWith('/teacher') || pathname === '/')) {
      return NextResponse.redirect(new URL('/admin/status', request.url));
    }

    // Teacher trying to access admin/principal routes → redirect to teacher
    if (!isAdmin && (pathname.startsWith('/admin') || pathname.startsWith('/principal'))) {
      return NextResponse.redirect(new URL('/teacher', request.url));
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons|.*\\.png$).*)',
  ],
};
