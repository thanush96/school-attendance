import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();

  const url = new URL(request.url);
  const dateFrom = url.searchParams.get('from');
  const dateTo = url.searchParams.get('to');
  const grade = url.searchParams.get('grade');
  const room_code = url.searchParams.get('room_code');
  const teacher_id = url.searchParams.get('teacher_id');
  const subject = url.searchParams.get('subject');
  const period_type = url.searchParams.get('period_type');
  const status = url.searchParams.get('status');

  const page = parseInt(url.searchParams.get('page') || '1');
  const pageSize = parseInt(url.searchParams.get('pageSize') || '10');
  const exportAll = url.searchParams.get('export') === 'true';

  let query = supabase.from('attendance_logs').select(`
    *,
    profiles!inner(full_name, staff_id),
    classrooms!inner(display_name, grade)
  `, { count: 'exact' });

  if (profile?.role === 'teacher') {
    query = query.eq('teacher_id', user.id);
  }

  if (dateFrom) query = query.gte('check_in_at', dateFrom);
  if (dateTo) query = query.lte('check_in_at', `${dateTo}T23:59:59`);
  if (grade) query = query.eq('classrooms.grade', parseInt(grade));
  if (room_code) query = query.eq('room_code', room_code);
  if (teacher_id) query = query.eq('teacher_id', teacher_id);
  if (subject) query = query.eq('subject', subject);
  if (period_type) query = query.eq('period_type', period_type);
  if (status) query = query.eq('status', status);

  query = query.order('check_in_at', { ascending: false });

  if (!exportAll) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);
  }

  const { data, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const logs = (data || []).map((log: Record<string, unknown>) => ({
    ...log,
    teacher_name: (log.profiles as Record<string, string>)?.full_name,
    teacher_staff_id: (log.profiles as Record<string, string>)?.staff_id,
    classroom_display_name: (log.classrooms as Record<string, unknown>)?.display_name,
    grade: (log.classrooms as Record<string, unknown>)?.grade,
  }));

  return NextResponse.json({ data: logs, total: count || 0, page, pageSize });
}

// PATCH - admin fix missed checkout
export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { log_id, check_out_at, lesson_note, force_checkout, reason } = await request.json();
  if (!log_id) {
    return NextResponse.json({ error: 'log_id required' }, { status: 400 });
  }

  if (force_checkout === true) {
    const resolutionReason = typeof reason === 'string' ? reason.trim() : '';
    if (resolutionReason.length < 3 || resolutionReason.length > 1000) {
      return NextResponse.json({ error: 'A resolution reason between 3 and 1000 characters is required.' }, { status: 400 });
    }

    const { data: log, error: logError } = await supabase
      .from('attendance_logs')
      .select('check_in_at, check_out_at, status, lesson_note')
      .eq('id', log_id)
      .maybeSingle();
    if (logError) return NextResponse.json({ error: logError.message }, { status: 500 });
    if (!log) return NextResponse.json({ error: 'Log not found' }, { status: 404 });
    if (log.status !== 'active' || log.check_out_at) {
      return NextResponse.json({ error: 'This session is no longer open.' }, { status: 409 });
    }

    const checkOutAt = new Date().toISOString();
    const checkOut = new Date(checkOutAt);
    const duration_mins = Math.max(0, Math.floor(
      (checkOut.getTime() - new Date(log.check_in_at).getTime()) / 60000
    ));
    const auditNote = `[Admin resolution ${checkOutAt} by ${user.id}] ${resolutionReason}`;
    const lessonNote = [log.lesson_note, auditNote].filter(Boolean).join('\n');
    const { data: updated, error } = await supabase
      .from('attendance_logs')
      .update({
        check_out_at: checkOutAt,
        duration_mins,
        lesson_note: lessonNote,
        status: 'edited_by_admin',
      })
      .eq('id', log_id)
      .eq('status', 'active')
      .is('check_out_at', null)
      .select('id')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!updated) return NextResponse.json({ error: 'This session was already resolved.' }, { status: 409 });
    return NextResponse.json({ success: true, check_out_at: checkOutAt, reason: resolutionReason });
  }

  if (!check_out_at) {
    return NextResponse.json({ error: 'check_out_at required' }, { status: 400 });
  }

  const checkOut = new Date(check_out_at);
  if (Number.isNaN(checkOut.getTime())) {
    return NextResponse.json({ error: 'Invalid check_out_at' }, { status: 400 });
  }
  const { data: log, error: logError } = await supabase
    .from('attendance_logs')
    .select('check_in_at')
    .eq('id', log_id)
    .maybeSingle();
  if (logError) return NextResponse.json({ error: logError.message }, { status: 500 });
  if (!log) return NextResponse.json({ error: 'Log not found' }, { status: 404 });
  if (checkOut.getTime() < new Date(log.check_in_at).getTime()) {
    return NextResponse.json({ error: 'Check-out cannot be before check-in.' }, { status: 400 });
  }

  const duration_mins = Math.floor((checkOut.getTime() - new Date(log.check_in_at).getTime()) / 60000);

  const { error } = await supabase.from('attendance_logs').update({
    check_out_at,
    duration_mins,
    lesson_note: lesson_note || null,
    status: 'edited_by_admin',
  }).eq('id', log_id).is('check_out_at', null);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
