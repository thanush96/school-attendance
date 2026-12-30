import Dexie, { type EntityTable } from 'dexie';

export interface CachedProfile {
  id: string;
  staff_id: string;
  title: string;
  full_name: string;
  username: string;
  role: 'teacher' | 'principal' | 'admin';
  subjects: string[];
  approved_classes: string[];
  phone: string;
  must_change_password: boolean;
  is_active: boolean;
  is_deleted: boolean;
}

export interface CachedClassroom {
  id: string;
  room_code: string;
  grade: number;
  section_or_stream: string;
  display_name: string;
  assigned_teacher_id: string | null;
  primary_subject: string | null;
}

export interface CachedTimetableSlot {
  id: string;
  day_of_week: number;
  period_number: number;
  start_time: string;
  end_time: string;
  room_code: string;
  teacher_id: string;
  subject: string;
  classroom_display_name?: string;
  grade?: number;
  approved?: boolean | null;
  is_approved?: boolean | null;
  isApproved?: boolean | null;
  approval_status?: string | null;
  approvalStatus?: string | null;
  status?: string | null;
  assigned_subject?: string | null;
  assignedSubject?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface CachedTimetableMetadata {
  teacher_id: string;
  version_tag: string;
  cached_at: string;
}

export interface CachedSubject {
  id: string;
  name: string;
  code: string | null;
  section: string;
  grades: number[];
}

export interface CachedPeriod {
  id: string;
  period_number: number;
  label: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
}

export interface SyncQueueItem {
  id: string; // client-generated UUID
  type: 'checkin' | 'checkout';
  teacher_id: string;
  room_code: string;
  subject: string;
  period_type: 'regular' | 'relief' | 'double_period';
  check_in_at: string;
  check_out_at?: string;
  duration_mins?: number;
  lesson_note?: string;
  mismatch_reason?: string;
  status: 'active' | 'completed';
  synced: number; // 0 = pending, 1 = synced
  created_at: string;
}

export interface ActiveSession {
  id: string;
  teacher_id: string;
  room_code: string;
  display_name: string;
  subject: string;
  period_type: 'regular' | 'relief' | 'double_period';
  check_in_at: string;
  is_double: boolean;
  duration_mins?: number;
}

export interface CachedSession {
  key: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

const db = new Dexie('SchoolAttendance') as Dexie & {
  profiles: EntityTable<CachedProfile, 'id'>;
  classrooms: EntityTable<CachedClassroom, 'id'>;
  subjects: EntityTable<CachedSubject, 'id'>;
  periods: EntityTable<CachedPeriod, 'id'>;
  timetableSlots: EntityTable<CachedTimetableSlot, 'id'>;
  timetableCache: EntityTable<CachedTimetableMetadata, 'teacher_id'>;
  syncQueue: EntityTable<SyncQueueItem, 'id'>;
  activeSessions: EntityTable<ActiveSession, 'id'>;
  authSession: EntityTable<CachedSession, 'key'>;
};

db.version(1).stores({
  profiles: 'id, staff_id, username',
  classrooms: 'id, room_code, grade',
  periods: 'id, period_number',
  syncQueue: 'id, synced, created_at',
  activeSessions: 'id, room_code',
  authSession: 'key',
});

db.version(2).stores({
  profiles: 'id, staff_id, username',
  classrooms: 'id, room_code, grade',
  periods: 'id, period_number',
  timetableSlots: 'id, day_of_week, teacher_id, room_code',
  syncQueue: 'id, synced, created_at',
  activeSessions: 'id, room_code',
  authSession: 'key',
});

db.version(3).stores({
  profiles: 'id, staff_id, username',
  classrooms: 'id, room_code, grade',
  subjects: 'id, name, section',
  periods: 'id, period_number',
  timetableSlots: 'id, day_of_week, teacher_id, room_code',
  syncQueue: 'id, synced, created_at',
  activeSessions: 'id, room_code',
  authSession: 'key',
});

db.version(4).stores({
  profiles: 'id, staff_id, username',
  classrooms: 'id, room_code, grade',
  subjects: 'id, name, section',
  periods: 'id, period_number',
  timetableSlots: 'id, day_of_week, teacher_id, room_code',
  timetableCache: 'teacher_id',
  syncQueue: 'id, synced, created_at',
  activeSessions: 'id, room_code',
  authSession: 'key',
});

db.version(5).stores({
  profiles: 'id, staff_id, username',
  classrooms: 'id, room_code, grade',
  subjects: 'id, name, section',
  periods: 'id, period_number',
  timetableSlots: 'id, day_of_week, teacher_id, room_code',
  timetableCache: 'teacher_id',
  syncQueue: 'id, synced, created_at',
  activeSessions: 'id, room_code, teacher_id',
  authSession: 'key',
});

export { db };
