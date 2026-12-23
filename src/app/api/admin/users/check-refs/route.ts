import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: adminProfile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!adminProfile || !['admin', 'principal'].includes(adminProfile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const teacherId = request.nextUrl.searchParams.get('teacher_id');
  if (!teacherId) return NextResponse.json({ error: 'teacher_id required' }, { status: 400 });

  const [activeSessions, assignedClasses, timetableSlots] = await Promise.all([
    supabase.from('attendance_logs').select('id, room_code').eq('teacher_id', teacherId).eq('status', 'active'),
    supabase.from('classrooms').select('id, display_name').eq('assigned_teacher_id', teacherId),
    supabase.from('timetable_slots').select('id, day_of_week, period_number, room_code, subject').eq('teacher_id', teacherId),
  ]);

  return NextResponse.json({
    active_sessions: activeSessions.data || [],
    assigned_classes: assignedClasses.data || [],
    timetable_slots: timetableSlots.data || [],
    has_references: (activeSessions.data?.length || 0) > 0 ||
      (assignedClasses.data?.length || 0) > 0 ||
      (timetableSlots.data?.length || 0) > 0,
  });
}
