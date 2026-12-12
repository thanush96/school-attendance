import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const pageSize = parseInt(url.searchParams.get('pageSize') || '10');
  const dateFrom = url.searchParams.get('from');
  const dateTo = url.searchParams.get('to');
  const roomCode = url.searchParams.get('room_code');
  const exportAll = url.searchParams.get('export') === 'true';

  let query = supabase.from('classroom_visits').select(`
    *,
    profiles(full_name, title, staff_id),
    classrooms(display_name, grade)
  `, { count: 'exact' });

  if (dateFrom) query = query.gte('started_at', dateFrom);
  if (dateTo) query = query.lte('started_at', `${dateTo}T23:59:59`);
  if (roomCode) query = query.eq('room_code', roomCode);

  query = query.order('started_at', { ascending: false });

  if (!exportAll) {
    const from = (page - 1) * pageSize;
    query = query.range(from, from + pageSize - 1);
  }

  const { data, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const visits = (data || []).map((v: Record<string, unknown>) => ({
    ...v,
    visitor_name: (v.profiles as Record<string, string>)?.full_name,
    visitor_title: (v.profiles as Record<string, string>)?.title,
    classroom_display_name: (v.classrooms as Record<string, unknown>)?.display_name,
    grade: (v.classrooms as Record<string, unknown>)?.grade,
  }));

  return NextResponse.json({ data: visits, total: count || 0, page, pageSize });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Only principals/admins can log visits' }, { status: 403 });
  }

  const { room_code, purpose, notes } = await request.json();
  if (!room_code) return NextResponse.json({ error: 'room_code required' }, { status: 400 });

  const { data, error } = await supabase.from('classroom_visits').insert({
    visitor_id: user.id,
    room_code,
    purpose: purpose || 'Classroom Observation',
    notes: notes || null,
    started_at: new Date().toISOString(),
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}

export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, remarks } = await request.json();
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const { data: visit } = await supabase.from('classroom_visits').select('started_at').eq('id', id).single();
  if (!visit) return NextResponse.json({ error: 'Visit not found' }, { status: 404 });

  const endedAt = new Date().toISOString();
  const durationMins = Math.floor((new Date(endedAt).getTime() - new Date(visit.started_at).getTime()) / 60000);

  const { error } = await supabase.from('classroom_visits').update({
    ended_at: endedAt,
    duration_mins: durationMins,
    remarks: remarks || null,
  }).eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
