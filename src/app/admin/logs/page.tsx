'use client';

import { useState, useEffect } from 'react';
import { Download, Printer, Filter, X, Pencil } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { AttendanceLog, Profile, Classroom } from '@/lib/types';
import { Pagination } from '@/components/Pagination';

const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

export default function LogsPage() {
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [fetchLoading, setFetchLoading] = useState(true);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);

  // Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterGrade, setFilterGrade] = useState('');
  const [filterRoom, setFilterRoom] = useState('');
  const [filterTeacher, setFilterTeacher] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [filterType, setFilterType] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Fix checkout modal
  const [fixLog, setFixLog] = useState<AttendanceLog | null>(null);
  const [fixTime, setFixTime] = useState('');
  const [fixNote, setFixNote] = useState('');

  useEffect(() => {
    Promise.all([
      fetch('/api/admin/users?role=teacher&all=true').then(r => r.json()),
      fetch('/api/classrooms').then(r => r.json()),
    ]).then(([t, c]) => {
      setTeachers(Array.isArray(t) ? t : t.data ?? []);
      setClassrooms(Array.isArray(c) ? c : c.data ?? []);
    });
  }, []);

  // Reset page to 1 whenever any filter changes
  useEffect(() => {
    setPage(1);
  }, [dateFrom, dateTo, filterGrade, filterRoom, filterTeacher, filterSubject, filterType]);

  const buildFilterParams = () => {
    const params = new URLSearchParams();
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    if (filterGrade) params.set('grade', filterGrade);
    if (filterRoom) params.set('room_code', filterRoom);
    if (filterTeacher) params.set('teacher_id', filterTeacher);
    if (filterSubject) params.set('subject', filterSubject);
    if (filterType) params.set('period_type', filterType);
    return params;
  };

  const fetchLogs = async () => {
    setFetchLoading(true);
    const params = buildFilterParams();
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));

    const res = await fetch(`/api/attendance/logs?${params}`);
    if (res.ok) {
      const result = await res.json();
      setLogs(result.data);
      setTotal(result.total);
    }
    setFetchLoading(false);
  };

  useEffect(() => { fetchLogs(); }, [dateFrom, dateTo, filterGrade, filterRoom, filterTeacher, filterSubject, filterType, page, pageSize]);

  const handleFixCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixLog || !fixTime) return;

    const checkOutAt = new Date(`${new Date(fixLog.check_in_at).toISOString().split('T')[0]}T${fixTime}`).toISOString();
    await fetch('/api/attendance/logs', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ log_id: fixLog.id, check_out_at: checkOutAt, lesson_note: fixNote }),
    });
    setFixLog(null);
    setFixTime('');
    setFixNote('');
    fetchLogs();
  };

  // Excel export with 3 sheets — fetches ALL matching records (no pagination)
  const exportExcel = async () => {
    const params = buildFilterParams();
    params.set('export', 'true');

    const exportRes = await fetch(`/api/attendance/logs?${params}`);
    if (!exportRes.ok) return;
    const exportData = await exportRes.json();
    const allLogs: AttendanceLog[] = exportData.data;

    // Sheet 1: Attendance Logs
    const sheet1Data = allLogs.map(l => ({
      Date: new Date(l.check_in_at).toLocaleDateString('en-LK'),
      Grade: l.grade || '',
      'Class/Stream': l.classroom_display_name || l.room_code,
      Period: '',
      'Staff ID': l.teacher_staff_id || '',
      'Teacher Name': l.teacher_name || '',
      Subject: l.subject,
      Type: l.period_type,
      'Check-In': new Date(l.check_in_at).toLocaleTimeString('en-LK'),
      'Check-Out': l.check_out_at ? new Date(l.check_out_at).toLocaleTimeString('en-LK') : 'MISSING',
      'Duration (Mins)': l.duration_mins || '',
      'Lesson Note': l.lesson_note || '',
      Status: l.status,
      'Mismatch Reason': l.mismatch_reason || '',
    }));

    // Sheet 2: Teacher Workload
    const teacherMap = new Map<string, {
      staff_id: string; name: string; regular: number; relief: number; double: number; total_hrs: number; missed: number;
    }>();
    allLogs.forEach(l => {
      const key = l.teacher_id;
      if (!teacherMap.has(key)) {
        teacherMap.set(key, { staff_id: l.teacher_staff_id || '', name: l.teacher_name || '', regular: 0, relief: 0, double: 0, total_hrs: 0, missed: 0 });
      }
      const t = teacherMap.get(key)!;
      if (l.period_type === 'regular') t.regular++;
      else if (l.period_type === 'relief') t.relief++;
      else if (l.period_type === 'double_period') t.double++;
      t.total_hrs += (l.duration_mins || 0) / 60;
      if (!l.check_out_at) t.missed++;
    });
    const sheet2Data = Array.from(teacherMap.values()).map(t => ({
      'Staff ID': t.staff_id,
      'Teacher Name': t.name,
      'Regular Periods': t.regular,
      'Relief Periods': t.relief,
      'Double Periods': t.double,
      'Total Teaching Hours': Math.round(t.total_hrs * 10) / 10,
      'Missed Check-Outs': t.missed,
    }));

    // Sheet 3: Subject Coverage by Grade
    const coverageMap = new Map<string, number>();
    allLogs.forEach(l => {
      const key = `G${l.grade || '?'}_${l.room_code}_${l.subject}`;
      coverageMap.set(key, (coverageMap.get(key) || 0) + 1);
    });
    const sheet3Data = Array.from(coverageMap.entries()).map(([key, count]) => {
      const [grade, room, subject] = key.split('_');
      return { Grade: grade.replace('G', ''), 'Class/Stream': room, Subject: subject, 'Periods Completed': count };
    }).sort((a, b) => parseInt(a.Grade) - parseInt(b.Grade));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1Data), 'Attendance Logs');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2Data), 'Teacher Workload');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet3Data), 'Subject Coverage');
    XLSX.writeFile(wb, `attendance_report_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <main className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-3">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900">Attendance Logs</h2>
          <p className="text-sm text-slate-500 mt-1">{total} records found</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setShowFilters(!showFilters)} className={`flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg transition-colors ${showFilters ? 'bg-blue-100 text-blue-800' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
            <Filter size={15} className="text-slate-700" /> Filters
          </button>
          <button onClick={exportExcel} disabled={fetchLoading} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-green-100 text-green-800 rounded-lg hover:bg-green-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            <Download size={15} /> Export Excel
          </button>
          <button onClick={() => window.print()} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors">
            <Printer size={15} className="text-slate-700" /> Print
          </button>
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 lg:p-6 mb-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4 print:hidden shadow-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">From Date</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">To Date</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Grade</label>
            <select value={filterGrade} onChange={e => setFilterGrade(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none">
              <option value="">All Grades</option>
              {GRADES.map(g => <option key={g} value={g}>Grade {g}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Class/Stream</label>
            <select value={filterRoom} onChange={e => setFilterRoom(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none">
              <option value="">All Classes</option>
              {classrooms.map(c => <option key={c.id} value={c.room_code}>{c.display_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Teacher</label>
            <select value={filterTeacher} onChange={e => setFilterTeacher(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none">
              <option value="">All Teachers</option>
              {teachers.filter(t => t.role === 'teacher').map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Subject</label>
            <input type="text" value={filterSubject} onChange={e => setFilterSubject(e.target.value)} placeholder="e.g., Mathematics" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Period Type</label>
            <select value={filterType} onChange={e => setFilterType(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none">
              <option value="">All Types</option>
              <option value="regular">Regular</option>
              <option value="relief">Relief</option>
              <option value="double_period">Double Period</option>
            </select>
          </div>
        </div>
      )}

      {/* Logs Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Date</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Class</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Teacher</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Subject</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Type</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Check In</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Check Out</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Duration</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Lesson Note</th>
                <th className="text-left px-4 lg:px-5 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Status</th>
                <th className="px-4 lg:px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fetchLoading ? (
                <tr><td colSpan={11} className="px-5 py-12 text-center text-slate-400">Loading...</td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={11} className="px-5 py-12 text-center text-slate-400">No logs found. Adjust your filters or wait for teacher activity.</td></tr>
              ) : logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 lg:px-5 py-3 text-slate-700 whitespace-nowrap">{new Date(l.check_in_at).toLocaleDateString('en-LK', { year: 'numeric', month: 'short', day: 'numeric' })}</td>
                  <td className="px-4 lg:px-5 py-3 font-medium text-slate-900">{l.classroom_display_name || l.room_code}</td>
                  <td className="px-4 lg:px-5 py-3 text-slate-700">{l.teacher_name}</td>
                  <td className="px-4 lg:px-5 py-3 text-slate-700">{l.subject}</td>
                  <td className="px-4 lg:px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        l.period_type === 'relief' ? 'bg-amber-100 text-amber-700' :
                        l.period_type === 'double_period' ? 'bg-purple-100 text-purple-700' :
                        'bg-blue-100 text-blue-700'
                      }`}>
                        {l.period_type === 'double_period' ? 'Double' : l.period_type === 'relief' ? 'Relief' : 'Regular'}
                      </span>
                      {l.mismatch_reason && (() => {
                        const r = l.mismatch_reason;
                        const badges: { label: string; cls: string }[] = [];
                        if (r.includes('unapproved_grade')) badges.push({ label: 'Unapproved Grade', cls: 'bg-red-100 text-red-700' });
                        if (r.includes('timetable_mismatch')) badges.push({ label: 'Mismatch', cls: 'bg-orange-100 text-orange-700' });
                        if (r.includes('free_period')) badges.push({ label: 'Free Period', cls: 'bg-orange-100 text-orange-700' });
                        if (r.includes('swap')) badges.push({ label: 'Swap', cls: 'bg-cyan-100 text-cyan-700' });
                        if (r.includes('extra_class')) badges.push({ label: 'Extra', cls: 'bg-indigo-100 text-indigo-700' });
                        if (r.includes('exam')) badges.push({ label: 'Exam', cls: 'bg-slate-200 text-slate-700' });
                        return badges.map(b => <span key={b.label} className={`px-2 py-0.5 rounded-full text-xs font-medium ${b.cls}`}>{b.label}</span>);
                      })()}
                    </div>
                  </td>
                  <td className="px-4 lg:px-5 py-3 text-slate-700 whitespace-nowrap">{new Date(l.check_in_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}</td>
                  <td className="px-4 lg:px-5 py-3 whitespace-nowrap">
                    {l.check_out_at
                      ? <span className="text-slate-700">{new Date(l.check_out_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}</span>
                      : <span className="text-red-500 font-semibold bg-red-50 px-2 py-0.5 rounded">MISSING</span>
                    }
                  </td>
                  <td className="px-4 lg:px-5 py-3 text-slate-700">{l.duration_mins ? `${l.duration_mins} min` : '-'}</td>
                  <td className="px-4 lg:px-5 py-3 text-slate-500 max-w-[200px] truncate" title={l.lesson_note || ''}>{l.lesson_note || '-'}</td>
                  <td className="px-4 lg:px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      l.status === 'active' ? 'bg-green-100 text-green-700' :
                      l.status === 'completed' ? 'bg-slate-100 text-slate-600' :
                      l.status === 'edited_by_admin' ? 'bg-orange-100 text-orange-700' :
                      'bg-yellow-100 text-yellow-700'
                    }`}>{l.status.replace('_', ' ')}</span>
                  </td>
                  <td className="px-4 lg:px-5 py-3">
                    {!l.check_out_at && (
                      <button onClick={() => setFixLog(l)} className="p-1.5 text-amber-600 hover:text-amber-700 hover:bg-amber-50 rounded transition-colors" title="Fix missed checkout">
                        <Pencil size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          loading={fetchLoading}
          onPageChange={setPage}
          onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
        />
      </div>

      {/* Fix Checkout Modal */}
      {fixLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="font-semibold">Fix Missed Check-Out</h3>
              <button onClick={() => setFixLog(null)} className="p-1 text-slate-400"><X size={18} /></button>
            </div>
            <form onSubmit={handleFixCheckout} className="p-6 space-y-3">
              <p className="text-sm text-slate-600">
                {fixLog.teacher_name} - {fixLog.classroom_display_name || fixLog.room_code}
              </p>
              <p className="text-xs text-slate-400">
                Checked in at {new Date(fixLog.check_in_at).toLocaleTimeString('en-LK')}
              </p>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Check-Out Time</label>
                <input type="time" value={fixTime} onChange={e => setFixTime(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Lesson Note (optional)</label>
                <input type="text" value={fixNote} onChange={e => setFixNote(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <button type="submit" className="w-full py-2 bg-amber-600 text-white rounded-lg font-medium">Save Check-Out</button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
