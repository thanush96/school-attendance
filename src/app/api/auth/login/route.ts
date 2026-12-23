import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function POST(request: NextRequest) {
  const { username, password } = await request.json();

  if (!username || !password) {
    return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
  }

  const domain = process.env.NEXT_PUBLIC_SCHOOL_DOMAIN || 'school.local';
  const email = `${username}@${domain}`;

  const cookieStore = await cookies();
  const isProduction = process.env.NODE_ENV === 'production';
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, {
              ...options,
              secure: isProduction,
              sameSite: 'lax',
            })
          );
        },
      },
    }
  );

  console.log('[LOGIN] Attempting:', { email, passwordLength: password.length });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    console.log('[LOGIN] Failed:', error.message);
    return NextResponse.json({ error: `Login failed: ${error.message}` }, { status: 401 });
  }

  console.log('[LOGIN] Success:', data.user.id);

  // Get profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single();

  return NextResponse.json({
    user: data.user,
    session: data.session,
    profile,
  });
}
