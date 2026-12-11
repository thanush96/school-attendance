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

  const { user_id } = await request.json();
  if (!user_id) return NextResponse.json({ error: 'user_id required' }, { status: 400 });

  const admin = await createAdminSupabase();

  // Ban in auth so they can't log in
  await admin.auth.admin.updateUserById(user_id, { ban_duration: '876000h' });

  // Soft delete via DB function
  await admin.rpc('soft_delete_teacher', { p_teacher_id: user_id });

  return NextResponse.json({ success: true });
}
