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

  const { users } = await request.json();
  if (!Array.isArray(users) || users.length === 0) {
    return NextResponse.json({ error: 'No users provided' }, { status: 400 });
  }

  const admin = await createAdminSupabase();
  const domain = process.env.NEXT_PUBLIC_SCHOOL_DOMAIN || 'school.local';
  const results: { username: string; success: boolean; error?: string }[] = [];

  for (const u of users) {
    try {
      const email = `${u.username}@${domain}`;

      const { data: authUser, error: authError } = await admin.auth.admin.createUser({
        email,
        password: u.password,
        email_confirm: true,
      });

      if (authError) {
        results.push({ username: u.username, success: false, error: authError.message });
        continue;
      }

      const subjects = typeof u.subjects === 'string'
        ? u.subjects.split(',').map((s: string) => s.trim()).filter(Boolean)
        : u.subjects || [];

      const approved_classes = typeof u.approved_classes === 'string'
        ? u.approved_classes.split(',').map((s: string) => s.trim()).filter(Boolean)
        : u.approved_classes || [];

      const { error: profileError } = await admin.from('profiles').insert({
        id: authUser.user.id,
        staff_id: u.staff_id,
        full_name: u.full_name,
        username: u.username,
        role: u.role || 'teacher',
        subjects,
        approved_classes,
        phone: u.phone || '',
        must_change_password: true,
      });

      if (profileError) {
        await admin.auth.admin.deleteUser(authUser.user.id);
        results.push({ username: u.username, success: false, error: profileError.message });
      } else {
        results.push({ username: u.username, success: true });
      }
    } catch (e) {
      results.push({ username: u.username, success: false, error: 'Unexpected error' });
    }
  }

  const successCount = results.filter(r => r.success).length;
  return NextResponse.json({ results, total: users.length, success: successCount });
}
