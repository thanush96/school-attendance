'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Profile, Classroom, TimetableSlot, PeriodSchedule, Subject } from '@/lib/types';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SHORT_DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr'];
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];

// Chronological row order for the aSc-style grid
// break rows use their label; teaching rows use period_number
type ScheduleRow =
  | { type: 'break'; label: string; start_time: string; end_time: string }
  | { type: 'period'; period_number: number };

const SCHEDULE_ORDER: ScheduleRow[] = [
  { type: 'break', label: 'Assembly', start_time: '07:30', end_time: '07:50' },
  { type: 'period', period_number: 1 },
  { type: 'break', label: 'Marking', start_time: '08:30', end_time: '08:35' },
  { type: 'period', period_number: 2 },
  { type: 'period', period_number: 3 },
  { type: 'period', period_number: 4 },
  { type: 'break', label: 'INTERVAL', start_time: '10:35', end_time: '10:50' },
  { type: 'period', period_number: 5 },
  { type: 'period', period_number: 6 },
  { type: 'period', period_number: 7 },
  { type: 'period', period_number: 8 },
];

// Color palette for subjects
const SUBJECT_COLORS: Record<string, string> = {};
const COLOR_PALETTE = [
  'bg-blue-100 border-blue-300 text-blue-900',
  'bg-green-100 border-green-300 text-green-900',
  'bg-purple-100 border-purple-300 text-purple-900',
  'bg-orange-100 border-orange-300 text-orange-900',
  'bg-pink-100 border-pink-300 text-pink-900',
  'bg-teal-100 border-teal-300 text-teal-900',
  'bg-indigo-100 border-indigo-300 text-indigo-900',
  'bg-yellow-100 border-yellow-300 text-yellow-900',
  'bg-red-100 border-red-300 text-red-900',
  'bg-cyan-100 border-cyan-300 text-cyan-900',
];
let colorIndex = 0;

function getSubjectColor(subject: string): string {
  if (!SUBJECT_COLORS[subject]) {
    SUBJECT_COLORS[subject] = COLOR_PALETTE[colorIndex % COLOR_PALETTE.length];
    colorIndex++;
  }
  return SUBJECT_COLORS[subject];
}

function formatTime(t: string): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')}`;
}

type ViewMode = 'class' | 'teacher' | 'weekly';

interface SlotModalData {
  slot?: TimetableSlot;
  day_of_week: number;
  period_number: number;
  room_code: string;
  teacher_id: string;
  subject: string;
  start_time: string;
  end_time: string;
}

export default function TimetablePage() {
  const [viewMode, setViewMode] = useState<ViewMode>('class');
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [periodSchedules, setPeriodSchedules] = useState<PeriodSchedule[]>([]);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(false);

  // Selections
  const [selectedClassroom, setSelectedClassroom] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [selectedDay, setSelectedDay] = useState(1);

  // Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalData, setModalData] = useState<SlotModalData | null>(null);
  const [saving, setSaving] = useState(false);

  // Fetch base data on mount
  useEffect(() => {
    async function fetchBaseData() {
      const [crRes, tRes, psRes, subRes] = await Promise.all([
        fetch('/api/classrooms'),
        fetch('/api/admin/users?role=teacher&all=true'),
        fetch('/api/period-schedules'),
        fetch('/api/subjects'),
      ]);
      if (crRes.ok) {
        const data = await crRes.json();
        setClassrooms(Array.isArray(data) ? data : data.data ?? []);
      }
      if (tRes.ok) {
        const data = await tRes.json();
        const allUsers: Profile[] = Array.isArray(data) ? data : data.data ?? [];
        setTeachers(allUsers.filter((u) => u.role === 'teacher' && !u.is_deleted && u.is_active));
      }
      if (psRes.ok) {
        const data = await psRes.json();
        setPeriodSchedules(Array.isArray(data) ? data : data.data ?? []);
      }
      if (subRes.ok) {
        const data = await subRes.json();
        setAllSubjects(Array.isArray(data) ? data : data.data ?? []);
      }
    }
    fetchBaseData();
  }, []);

  // Teaching-only period schedules (excludes breaks)
  const teachingPeriods = useMemo(
    () => periodSchedules.filter((ps) => !ps.is_break).sort((a, b) => a.period_number - b.period_number),
    [periodSchedules]
  );

  // Cascading logic for modal
  const selectedRoomGrade = useMemo(() => {
    if (!modalData?.room_code) return null;
    return classrooms.find(c => c.room_code === modalData.room_code)?.grade ?? null;
  }, [modalData?.room_code, classrooms]);

  const filteredTeachers = useMemo(() => {
    if (!selectedRoomGrade) return teachers;
    if (allSubjects.length === 0) return teachers;
    return teachers.filter(t => {
      if (t.subjects.length === 0) return false;
      return t.subjects.some(ts =>
        allSubjects.some(s => s.name === ts && s.grades.includes(selectedRoomGrade))
      );
    });
  }, [selectedRoomGrade, teachers, allSubjects]);

  const filteredSubjects = useMemo(() => {
    if (!modalData?.teacher_id) return [];
    const teacher = teachers.find(t => t.id === modalData.teacher_id);
    if (!teacher) return [];
    if (selectedRoomGrade) {
      return teacher.subjects.filter(ts =>
        allSubjects.some(s => s.name === ts && s.grades.includes(selectedRoomGrade))
      );
    }
    return teacher.subjects;
  }, [modalData?.teacher_id, selectedRoomGrade, teachers, allSubjects]);

  // Auto-select subject when only one is available
  useEffect(() => {
    if (filteredSubjects.length === 1 && modalData && modalData.subject !== filteredSubjects[0]) {
      setModalData(prev => prev ? { ...prev, subject: filteredSubjects[0] } : prev);
    }
  }, [filteredSubjects, modalData?.teacher_id]);

  const fetchSlots = useCallback(async () => {
    let url = '';
    if (viewMode === 'class' && selectedClassroom) {
      url = `/api/timetable?room_code=${encodeURIComponent(selectedClassroom)}`;
    } else if (viewMode === 'teacher' && selectedTeacher) {
      url = `/api/timetable?teacher_id=${encodeURIComponent(selectedTeacher)}`;
    } else if (viewMode === 'weekly') {
      url = `/api/timetable?day_of_week=${selectedDay}`;
    } else {
      setSlots([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setSlots(Array.isArray(data) ? data : data.slots ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedClassroom, selectedTeacher, selectedDay]);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  function getPeriodTime(periodNum: number): { start_time: string; end_time: string } {
    const ps = teachingPeriods.find((p) => p.period_number === periodNum);
    return ps ? { start_time: ps.start_time, end_time: ps.end_time } : { start_time: '', end_time: '' };
  }

  function getSlot(day: number, period: number, roomCode?: string): TimetableSlot | undefined {
    return slots.find((s) => {
      const matchDay = s.day_of_week === day;
      const matchPeriod = s.period_number === period;
      if (roomCode) return matchDay && matchPeriod && s.room_code === roomCode;
      return matchDay && matchPeriod;
    });
  }

  function handleCellClick(day: number, period: number, roomCode?: string) {
    const existing = getSlot(day, period, roomCode);
    const times = getPeriodTime(period);
    if (existing) {
      setModalData({
        slot: existing,
        day_of_week: existing.day_of_week,
        period_number: existing.period_number,
        room_code: existing.room_code,
        teacher_id: existing.teacher_id,
        subject: existing.subject,
        start_time: existing.start_time || times.start_time,
        end_time: existing.end_time || times.end_time,
      });
    } else {
      setModalData({
        day_of_week: day,
        period_number: period,
        room_code: roomCode || selectedClassroom || '',
        teacher_id: viewMode === 'teacher' ? selectedTeacher : '',
        subject: '',
        start_time: times.start_time,
        end_time: times.end_time,
      });
    }
    setModalOpen(true);
  }

  async function handleSave() {
    if (!modalData) return;
    setSaving(true);
    try {
      const isEdit = !!modalData.slot;
      const method = isEdit ? 'PATCH' : 'POST';
      const body: Record<string, unknown> = {
        day_of_week: modalData.day_of_week,
        period_number: modalData.period_number,
        room_code: modalData.room_code,
        teacher_id: modalData.teacher_id,
        subject: modalData.subject,
        start_time: modalData.start_time,
        end_time: modalData.end_time,
      };
      if (isEdit) body.id = modalData.slot!.id;

      const res = await fetch('/api/timetable', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        setModalOpen(false);
        setModalData(null);
        fetchSlots();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!modalData?.slot) return;
    setSaving(true);
    try {
      const res = await fetch('/api/timetable', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: modalData.slot.id }),
      });
      if (res.ok) {
        setModalOpen(false);
        setModalData(null);
        fetchSlots();
      }
    } finally {
      setSaving(false);
    }
  }

  function getTeacherName(id: string) {
    return teachers.find((t) => t.id === id)?.full_name ?? id;
  }

  function getClassroomDisplay(code: string) {
    return classrooms.find((c) => c.room_code === code)?.display_name ?? code;
  }

  // Render a teaching cell
  function renderCell(slot: TimetableSlot | undefined, day: number, period: number, roomCode?: string) {
    if (!slot) {
      return (
        <td
          key={`${day}-${period}-${roomCode ?? ''}`}
          onClick={() => handleCellClick(day, period, roomCode)}
          className="border border-slate-200 p-2 text-center cursor-pointer hover:bg-slate-50 transition-colors min-w-[120px]"
        >
          <span className="text-slate-300 text-xs">+ Add</span>
        </td>
      );
    }
    const colorClass = getSubjectColor(slot.subject);
    return (
      <td
        key={`${day}-${period}-${roomCode ?? ''}`}
        onClick={() => handleCellClick(day, period, roomCode)}
        className="border border-slate-200 p-1.5 cursor-pointer hover:opacity-80 transition-opacity min-w-[120px]"
      >
        <div className={`rounded-md p-2 border ${colorClass} text-xs`}>
          <div className="font-semibold truncate">{slot.subject}</div>
          {viewMode === 'class' && (
            <div className="text-[11px] opacity-75 truncate mt-0.5">{slot.teacher_name || getTeacherName(slot.teacher_id)}</div>
          )}
          {viewMode === 'teacher' && (
            <div className="text-[11px] opacity-75 truncate mt-0.5">{slot.classroom_display_name || getClassroomDisplay(slot.room_code)}</div>
          )}
          {viewMode === 'weekly' && (
            <div className="text-[11px] opacity-75 truncate mt-0.5">{slot.teacher_name || getTeacherName(slot.teacher_id)}</div>
          )}
        </div>
      </td>
    );
  }

  // Render a break row (Assembly / Marking / INTERVAL) spanning all day columns
  function renderBreakRow(row: { label: string; start_time: string; end_time: string }, colSpan: number) {
    return (
      <tr key={`break-${row.label}`} className="bg-slate-50/80">
        <td className="border border-slate-200 px-3 py-1.5 bg-slate-100">
          <div className="font-semibold text-xs text-slate-500 uppercase tracking-wide">{row.label}</div>
          <div className="text-[10px] text-slate-400">{formatTime(row.start_time)} - {formatTime(row.end_time)}</div>
        </td>
        <td
          colSpan={colSpan}
          className="border border-slate-200 px-4 py-1.5 text-center text-xs text-slate-400 italic bg-slate-50/60"
        >
          {row.label}
        </td>
      </tr>
    );
  }

  // Render a teaching period row for class/teacher view
  function renderPeriodRow(period: number) {
    const times = getPeriodTime(period);
    return (
      <tr key={`period-${period}`}>
        <td className="border border-slate-200 px-3 py-2 bg-slate-50">
          <div className="font-semibold text-sm text-slate-700">{period}</div>
          {times.start_time && (
            <div className="text-[10px] text-slate-400">
              {formatTime(times.start_time)} - {formatTime(times.end_time)}
            </div>
          )}
        </td>
        {DAYS.map((_, dayIdx) => {
          const day = dayIdx + 1;
          const slot = getSlot(day, period);
          return renderCell(slot, day, period);
        })}
      </tr>
    );
  }

  // Render a teaching period row for the weekly grid (classrooms as columns)
  function renderWeeklyPeriodRow(period: number) {
    const times = getPeriodTime(period);
    return (
      <tr key={`period-${period}`}>
        <td className="border border-slate-200 px-3 py-2 bg-slate-50 sticky left-0 z-10">
          <div className="font-semibold text-sm text-slate-700">{period}</div>
          {times.start_time && (
            <div className="text-[10px] text-slate-400">
              {formatTime(times.start_time)} - {formatTime(times.end_time)}
            </div>
          )}
        </td>
        {classrooms.map((cr) => {
          const slot = getSlot(selectedDay, period, cr.room_code);
          return renderCell(slot, selectedDay, period, cr.room_code);
        })}
      </tr>
    );
  }

  return (
    <div className="p-4 lg:p-8 max-w-[1400px] mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Timetable Management</h1>
        <p className="text-sm text-slate-500 mt-1">Manage the weekly class and teacher schedules (Grades 6-13)</p>
      </div>

      {/* View Mode Tabs */}
      <div className="flex gap-1 mb-6 bg-slate-100 rounded-lg p-1 w-fit">
        {([
          { key: 'class' as ViewMode, label: 'Class View' },
          { key: 'teacher' as ViewMode, label: 'Teacher View' },
          { key: 'weekly' as ViewMode, label: 'Weekly Grid' },
        ]).map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setViewMode(key)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              viewMode === key
                ? 'bg-white text-blue-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Selector Row */}
      <div className="flex flex-wrap gap-4 mb-6">
        {viewMode === 'class' && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Select Classroom</label>
            <select
              value={selectedClassroom}
              onChange={(e) => setSelectedClassroom(e.target.value)}
              className="bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm min-w-[220px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="" className="text-slate-900">-- Choose a classroom --</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.room_code} className="text-slate-900">
                  {c.display_name} ({c.room_code})
                </option>
              ))}
            </select>
          </div>
        )}
        {viewMode === 'teacher' && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Select Teacher</label>
            <select
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              className="bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm min-w-[220px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="" className="text-slate-900">-- Choose a teacher --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id} className="text-slate-900">
                  {t.full_name} ({t.staff_id})
                </option>
              ))}
            </select>
          </div>
        )}
        {viewMode === 'weekly' && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Select Day</label>
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(Number(e.target.value))}
              className="bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm min-w-[180px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {DAYS.map((d, i) => (
                <option key={i + 1} value={i + 1} className="text-slate-900">
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      )}

      {/* Empty state */}
      {!loading && viewMode === 'class' && !selectedClassroom && (
        <div className="text-center py-16 text-slate-400">
          <p className="text-lg">Select a classroom to view its weekly timetable</p>
        </div>
      )}
      {!loading && viewMode === 'teacher' && !selectedTeacher && (
        <div className="text-center py-16 text-slate-400">
          <p className="text-lg">Select a teacher to view their weekly schedule</p>
        </div>
      )}

      {/* Class View / Teacher View: aSc-style grid */}
      {!loading && (viewMode === 'class' ? selectedClassroom : viewMode === 'teacher' ? selectedTeacher : false) && (
        <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-50">
                <th className="border border-slate-200 px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide w-[100px]">
                  Period / Time
                </th>
                {SHORT_DAYS.map((day, i) => (
                  <th
                    key={day}
                    className="border border-slate-200 px-3 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide"
                  >
                    {DAYS[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SCHEDULE_ORDER.map((row) =>
                row.type === 'break'
                  ? renderBreakRow(row, 5)
                  : renderPeriodRow(row.period_number)
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Weekly Grid View: Classrooms as columns */}
      {!loading && viewMode === 'weekly' && (
        <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-50">
                <th className="border border-slate-200 px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide w-[100px] sticky left-0 bg-slate-50 z-10">
                  Period / Time
                </th>
                {classrooms.map((cr) => (
                  <th
                    key={cr.id}
                    className="border border-slate-200 px-2 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide whitespace-nowrap"
                  >
                    {cr.display_name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SCHEDULE_ORDER.map((row) =>
                row.type === 'break'
                  ? renderBreakRow(row, classrooms.length)
                  : renderWeeklyPeriodRow(row.period_number)
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && modalData && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">
                {modalData.slot ? 'Edit Timetable Slot' : 'Add Timetable Slot'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {DAYS[modalData.day_of_week - 1]} - Period {modalData.period_number}
              </p>
            </div>
            <div className="px-6 py-4 space-y-4">
              {/* Day + Period (read-only) */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Day of Week</label>
                  <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 font-medium">
                    {DAYS[modalData.day_of_week - 1]}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Period</label>
                  <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 font-medium">
                    Period {modalData.period_number}
                  </div>
                </div>
              </div>

              {/* Classroom (Step 1) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  1. Classroom {selectedRoomGrade && <span className="text-blue-600">(Grade {selectedRoomGrade})</span>}
                </label>
                <select
                  value={modalData.room_code}
                  onChange={(e) => setModalData({
                    ...modalData,
                    room_code: e.target.value,
                    teacher_id: viewMode === 'teacher' ? modalData.teacher_id : '',
                    subject: '',
                  })}
                  className="w-full bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="" className="text-slate-900">-- Select classroom --</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.room_code}>
                      {c.display_name} ({c.room_code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Teacher (Step 2) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  2. Teacher {viewMode !== 'teacher' && selectedRoomGrade && <span className="text-slate-400">({filteredTeachers.length} available for Grade {selectedRoomGrade})</span>}
                </label>
                {viewMode === 'teacher' && selectedTeacher ? (
                  <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                      Locked
                    </span>
                    <span className="text-sm text-slate-800 font-medium">{getTeacherName(selectedTeacher)}</span>
                  </div>
                ) : (
                  <select
                    value={modalData.teacher_id}
                    onChange={(e) => setModalData({ ...modalData, teacher_id: e.target.value, subject: '' })}
                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={!modalData.room_code}
                  >
                    <option value="" className="text-slate-900">{modalData.room_code ? '-- Select teacher --' : '-- Select classroom first --'}</option>
                    {filteredTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({t.staff_id}) — {t.subjects.length} subject(s)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Subject (Step 3) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  3. Subject {modalData.teacher_id && <span className="text-slate-400">({filteredSubjects.length} available)</span>}
                </label>
                {filteredSubjects.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {filteredSubjects.map((subj) => (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setModalData({ ...modalData, subject: subj })}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                          modalData.subject === subj
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {subj}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-2">
                    {!modalData.teacher_id ? 'Select a teacher first' : 'No matching subjects for this teacher & grade'}
                  </p>
                )}
              </div>

              {/* Times (read-only) */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Start Time</label>
                  <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700">
                    {modalData.start_time || '—'}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">End Time</label>
                  <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700">
                    {modalData.end_time || '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
              <div>
                {modalData.slot && (
                  <button
                    onClick={handleDelete}
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    Delete
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { setModalOpen(false); setModalData(null); }}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || !modalData.room_code || !modalData.teacher_id || !modalData.subject || !modalData.start_time || !modalData.end_time}
                  className="px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : modalData.slot ? 'Update' : 'Add Slot'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
