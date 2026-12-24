import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';

export async function GET() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from('classrooms')
    .select('*')
    .order('grade')
    .order('room_code');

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

  const body = await request.json();
  const { room_code, grade, section_or_stream, display_name, section, assigned_teacher_id, primary_subject } = body;

  if (!room_code || !grade || !display_name) {
    return NextResponse.json({ error: 'Room code, grade and display name are required' }, { status: 400 });
  }

  const { data, error } = await supabase.from('classrooms').insert({
    room_code, grade, section_or_stream: section_or_stream || '', display_name,
    ...(section && { section }),
    ...(assigned_teacher_id && { assigned_teacher_id }),
    ...(primary_subject && { primary_subject }),
  }).select().single();

  if (error) {
    return NextResponse.json({ error: humanizeDbError(error.message, 'create') }, { status: 400 });
  }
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

  const body = await request.json();
  const { id, ...updates } = body;
  const oldRoomCode = body._old_room_code; // sent by the client when room_code changes
  delete updates._old_room_code;

  const { data, error } = await supabase.from('classrooms').update(updates).eq('id', id).select().single();

  if (error) {
    return NextResponse.json({ error: humanizeDbError(error.message, 'update') }, { status: 400 });
  }

  // If room_code changed, update profiles.approved_classes array references
  if (oldRoomCode && updates.room_code && oldRoomCode !== updates.room_code) {
    // Fetch profiles that reference the old room_code
    const { data: affectedProfiles } = await supabase
      .from('profiles')
      .select('id, approved_classes')
      .contains('approved_classes', [oldRoomCode]);

    if (affectedProfiles && affectedProfiles.length > 0) {
      for (const p of affectedProfiles) {
        const updatedClasses = p.approved_classes.map(
          (c: string) => c === oldRoomCode ? updates.room_code : c
        );
        await supabase.from('profiles').update({ approved_classes: updatedClasses }).eq('id', p.id);
      }
    }
  }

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

  const { id } = await request.json();

  // Try the safe_delete_classroom RPC first (handles child rows)
  const { data: rpcResult, error: rpcError } = await supabase.rpc('safe_delete_classroom', {
    p_classroom_id: id,
  });

  if (rpcError) {
    // RPC doesn't exist yet or other error — fall back to direct delete
    const { error: delError } = await supabase.from('classrooms').delete().eq('id', id);
    if (delError) {
      return NextResponse.json({ error: humanizeDbError(delError.message, 'delete') }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  }

  if (rpcResult && !rpcResult.success) {
    return NextResponse.json({ error: rpcResult.error }, { status: 400 });
  }

  return NextResponse.json({ success: true, deleted: rpcResult?.deleted });
}

/** Convert raw Postgres error messages into human-readable strings */
function humanizeDbError(msg: string, action: 'create' | 'update' | 'delete'): string {
  if (msg.includes('duplicate key') && msg.includes('room_code')) {
    return 'A classroom with this Room Code already exists. Please use a different code.';
  }
  if (msg.includes('violates foreign key constraint')) {
    if (msg.includes('attendance_logs')) {
      return 'Cannot ' + action + ' this classroom: it has attendance logs linked to it. Please remove or reassign them first.';
    }
    if (msg.includes('timetable_slots')) {
      return 'Cannot ' + action + ' this classroom: it has timetable slots assigned. Please remove them first.';
    }
    if (msg.includes('classroom_visits')) {
      return 'Cannot ' + action + ' this classroom: it has visit logs linked to it.';
    }
    return 'Cannot ' + action + ' this classroom: other records reference it. Please remove linked data first.';
  }
  if (msg.includes('violates check constraint')) {
    return 'Invalid data: please check the grade is between 6 and 13.';
  }
  return msg;
}
