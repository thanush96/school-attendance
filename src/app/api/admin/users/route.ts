import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase-server';

// GET users (admin/principal only) with pagination
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const pageSize = parseInt(url.searchParams.get('pageSize') || '10');
  const search = url.searchParams.get('search') || '';
  const showDeleted = url.searchParams.get('showDeleted') === 'true';
  const roleFilter = url.searchParams.get('role') || '';
  const all = url.searchParams.get('all') === 'true';
  const sortBy = url.searchParams.get('sortBy') || 'staff_id';
  const sortDir = url.searchParams.get('sortDir') || 'asc';

  let query = supabase.from('profiles').select('*', { count: 'exact' });

  if (!showDeleted) {
    query = query.eq('is_deleted', false);
  }

  if (roleFilter === 'teacher') {
    query = query.eq('role', 'teacher');
  } else if (roleFilter === 'admin') {
    query = query.in('role', ['admin', 'principal']);
  }

  if (search) {
    query = query.or(`full_name.ilike.%${search}%,staff_id.ilike.%${search}%,username.ilike.%${search}%`);
  }

  const validSortCols = ['staff_id', 'full_name', 'username', 'role', 'is_active', 'created_at'];
  const col = validSortCols.includes(sortBy) ? sortBy : 'staff_id';
  query = query.order(col, { ascending: sortDir !== 'desc' });

  if (!all) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);
  }

  const { data: profiles, error, count } = await query;

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (all) {
    return NextResponse.json(profiles);
  }

  return NextResponse.json({ data: profiles, total: count || 0, page, pageSize });
}

// POST create a single user
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: adminProfile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!adminProfile || !['admin', 'principal'].includes(adminProfile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const { staff_id, title, full_name, username, password, subjects, approved_classes, phone, role } = body;

  if (!full_name || !username || !password) {
    return NextResponse.json({ error: 'Full name, username and password are required' }, { status: 400 });
  }

  const admin = await createAdminSupabase();
  const domain = process.env.NEXT_PUBLIC_SCHOOL_DOMAIN || 'school.local';
  const email = `${username}@${domain}`;

  // Create auth user
  const { data: authUser, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (authError) {
    return NextResponse.json({ error: authError.message }, { status: 400 });
  }

  // Create profile
  const { error: profileError } = await admin.from('profiles').insert({
    id: authUser.user.id,
    staff_id: staff_id || `AUTO-${Date.now()}`,
    title: title || 'Mr.',
    full_name,
    username,
    role: role || 'teacher',
    subjects: subjects || [],
    approved_classes: approved_classes || [],
    phone: phone || '',
    must_change_password: true,
  });

  if (profileError) {
    // Rollback: delete auth user
    await admin.auth.admin.deleteUser(authUser.user.id);
    return NextResponse.json({ error: profileError.message }, { status: 400 });
  }

  return NextResponse.json({ success: true, user_id: authUser.user.id });
}

// PATCH update a user profile
export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: adminProfile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!adminProfile || !['admin', 'principal'].includes(adminProfile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const { user_id, ...updates } = body;

  if (!user_id) return NextResponse.json({ error: 'user_id required' }, { status: 400 });

  const admin = await createAdminSupabase();
  const { error } = await admin.from('profiles').update(updates).eq('id', user_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
