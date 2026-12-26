import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { items } = await request.json();
  if (!Array.isArray(items)) {
    return NextResponse.json({ error: 'items array required' }, { status: 400 });
  }

  const results: { id: string; success: boolean; error?: string }[] = [];

  for (const item of items) {
    const { error } = await supabase.rpc('upsert_attendance', {
      p_id: item.id,
      p_teacher_id: item.teacher_id,
      p_room_code: item.room_code,
      p_subject: item.subject,
      p_period_type: item.period_type,
      p_check_in_at: item.check_in_at,
      p_check_out_at: item.check_out_at || null,
      p_duration_mins: item.duration_mins || null,
      p_lesson_note: item.lesson_note || null,
      p_status: item.status,
      p_mismatch_reason: item.mismatch_reason || null,
    });

    results.push({
      id: item.id,
      success: !error,
      error: error?.message,
    });
  }

  return NextResponse.json({ results });
}
