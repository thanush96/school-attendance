export interface Profile {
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
  created_at: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string | null;
  section: string;
  grades: number[];
  created_at: string;
}

export interface Classroom {
  id: string;
  room_code: string;
  grade: number;
  section_or_stream: string;
  display_name: string;
  section: string;
  assigned_teacher_id: string | null;
  primary_subject: string | null;
  // Joined
  assigned_teacher_name?: string;
}

export interface TimetableSlot {
  id: string;
  day_of_week: number;
  period_number: number;
  start_time: string;
  end_time: string;
  room_code: string;
  teacher_id: string;
  subject: string;
  // Joined
  teacher_name?: string;
  classroom_display_name?: string;
  grade?: number;
}

export interface PeriodSchedule {
  id: string;
  period_number: number;
  label: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
}

export interface AttendanceLog {
  id: string;
  teacher_id: string;
  room_code: string;
  subject: string;
  period_type: 'regular' | 'relief' | 'double_period';
  check_in_at: string;
  check_out_at: string | null;
  duration_mins: number | null;
  lesson_note: string | null;
  status: 'active' | 'completed' | 'auto_closed' | 'edited_by_admin';
  mismatch_reason: string | null;
  synced_at: string;
  // Joined fields
  teacher_name?: string;
  teacher_staff_id?: string;
  teacher_title?: string;
  classroom_display_name?: string;
  grade?: number;
}

export interface BulkUploadRow {
  staff_id: string;
  full_name: string;
  username: string;
  password: string;
  subjects: string;
  approved_classes: string;
  phone: string;
  role: string;
}
