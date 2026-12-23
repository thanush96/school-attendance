import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase-server';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: adminProfile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!adminProfile || !['admin', 'principal'].includes(adminProfile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { user_id, new_password } = await request.json();
  if (!user_id || !new_password) {
    return NextResponse.json({ error: 'user_id and new_password required' }, { status: 400 });
  }

  const admin = await createAdminSupabase();
  const { error } = await admin.auth.admin.updateUserById(user_id, {
    password: new_password,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Set must_change_password flag
  await admin.from('profiles').update({ must_change_password: true }).eq('id', user_id);

  return NextResponse.json({ success: true });
}
