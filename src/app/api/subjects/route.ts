import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '0');
  const pageSize = parseInt(url.searchParams.get('pageSize') || '0');
  const search = url.searchParams.get('search') || '';
  const gradeFilter = url.searchParams.get('grade');

  let query = supabase.from('subjects').select('*', { count: 'exact' });

  if (search) {
    query = query.or(`name.ilike.%${search}%,code.ilike.%${search}%`);
  }
  if (gradeFilter) {
    query = query.contains('grades', [parseInt(gradeFilter)]);
  }

  query = query.order('name');

  // If page/pageSize provided, paginate; otherwise return all (for dropdowns/cache)
  if (page > 0 && pageSize > 0) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);
    const { data, error, count } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data, total: count || 0, page, pageSize });
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { name, code, section, grades } = await request.json();
  if (!name) return NextResponse.json({ error: 'Subject name required' }, { status: 400 });

  const { data, error } = await supabase.from('subjects').insert({
    name,
    code: code || null,
    section: section || 'Secondary',
    grades: grades || [],
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}

export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id, ...updates } = await request.json();
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const { data, error } = await supabase.from('subjects').update(updates).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}

export async function DELETE(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id, name } = await request.json();
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  // Check references before deleting
  const [teacherRefs, timetableRefs, classroomRefs] = await Promise.all([
    supabase.from('profiles').select('id').contains('subjects', [name]),
    supabase.from('timetable_slots').select('id').eq('subject', name),
    supabase.from('classrooms').select('id').eq('primary_subject', name),
  ]);

  const refCount = (teacherRefs.data?.length || 0) + (timetableRefs.data?.length || 0) + (classroomRefs.data?.length || 0);
  if (refCount > 0) {
    return NextResponse.json({
      error: `Cannot delete: subject is used by ${teacherRefs.data?.length || 0} teacher(s), ${timetableRefs.data?.length || 0} timetable slot(s), and ${classroomRefs.data?.length || 0} classroom(s)`,
    }, { status: 409 });
  }

  const { error } = await supabase.from('subjects').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
