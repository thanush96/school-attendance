import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if (profileError || profile?.role !== 'teacher') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const roomCode = new URL(request.url).searchParams.get('room_code')?.trim();
  if (!roomCode || roomCode.length > 40) {
    return NextResponse.json({ error: 'A valid room_code is required' }, { status: 400 });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ available: false }, { status: 503 });
  }

  try {
    const admin = await createAdminSupabase();
    const { data, error } = await admin
      .from('attendance_logs')
      .select('id')
      .eq('room_code', roomCode)
      .eq('status', 'active')
      .is('check_out_at', null)
      .neq('teacher_id', user.id)
      .limit(1);

    if (error) {
      console.error('Unable to check room occupancy:', error);
      return NextResponse.json({ available: false }, { status: 503 });
    }

    return NextResponse.json(
      { available: true, conflict: Boolean(data?.length) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Unable to check room occupancy:', error);
    return NextResponse.json({ available: false }, { status: 503 });
  }
}
