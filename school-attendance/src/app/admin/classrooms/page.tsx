'use client';

import { useState, useEffect, useRef } from 'react';
import { Plus, Printer, Pencil, Trash2, X, CheckSquare, Square, Loader2 } from 'lucide-react';
import type { Classroom, Profile, Subject } from '@/lib/types';
import QRCode from 'qrcode';

const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

export default function ClassroomsPage() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState<Classroom | null>(null);
  const [showQR, setShowQR] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const fetchData = async () => {
    setLoading(true);
    const [roomsRes, teachersRes, subjectsRes] = await Promise.all([
      fetch('/api/classrooms'),
      fetch('/api/admin/users'),
      fetch('/api/subjects'),
    ]);
    if (roomsRes.ok) {
      const rooms = await roomsRes.json();
      setClassrooms(rooms);
    }
    if (teachersRes.ok) {
      const users = await teachersRes.json();
      setTeachers(Array.isArray(users) ? users.filter((u: Profile) => u.role === 'teacher' && u.is_active !== false && u.is_deleted !== true) : []);
    }
    if (subjectsRes.ok) {
      const subs = await subjectsRes.json();
      setAllSubjects(Array.isArray(subs) ? subs : []);
    }
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  // Create
  const [form, setForm] = useState({ section: 'Junior Secondary', grade: 0, classLabel: '', room_code: '', display_name: '' });
  const [isSaving, setIsSaving] = useState(false);

  // Auto-generate room_code and display_name from grade + classLabel
  const autoRoomCode = (grade: number, label: string) => {
    if (!grade) return '';
    const clean = label.trim().replace(/\s+/g, '');
    return clean ? `${grade}${clean.substring(0, 4).toUpperCase()}` : `${grade}`;
  };
  const autoDisplayName = (grade: number, label: string) => {
    if (!grade) return '';
    return label.trim() ? `Grade ${grade} - ${label.trim()}` : `Grade ${grade}`;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    const roomCode = form.room_code || autoRoomCode(form.grade, form.classLabel);
    const displayName = form.display_name || autoDisplayName(form.grade, form.classLabel);
    const res = await fetch('/api/classrooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room_code: roomCode,
        grade: form.grade,
        section_or_stream: form.classLabel,
        display_name: displayName,
        section: form.section,
        assigned_teacher_id: null,
        primary_subject: null,
      }),
    });
    if (res.ok) {
      setShowCreate(false);
      setForm({ section: 'Junior Secondary', grade: 0, classLabel: '', room_code: '', display_name: '' });
      fetchData();
    } else {
      const data = await res.json();
      alert(data.error);
    }
    setIsSaving(false);
  };

  // Edit
  const inferSection = (grade: number) => {
    if (grade >= 6 && grade <= 9) return 'Junior Secondary';
    if (grade >= 10 && grade <= 11) return 'Senior Secondary (O/L)';
    return 'Collegiate (A/L)';
  };
  const [editForm, setEditForm] = useState({ section: 'Junior Secondary', grade: 0, classLabel: '', room_code: '', display_name: '' });

  useEffect(() => {
    if (showEdit) {
      setEditForm({
        section: (showEdit as unknown as Record<string, unknown>).section as string || inferSection(showEdit.grade),
        grade: showEdit.grade,
        classLabel: showEdit.section_or_stream || '',
        room_code: showEdit.room_code,
        display_name: showEdit.display_name,
      });
    }
  }, [showEdit]);

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showEdit || isSaving) return;
    setIsSaving(true);
    await fetch('/api/classrooms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: showEdit.id,
        grade: editForm.grade,
        section_or_stream: editForm.classLabel || '',
        room_code: editForm.room_code,
        display_name: editForm.display_name,
        section: editForm.section,
      }),
    });
    setShowEdit(null);
    setIsSaving(false);
    fetchData();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this classroom?')) return;
    await fetch('/api/classrooms', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    fetchData();
  };

  const getTeacherName = (id: string | null) => {
    if (!id) return null;
    return teachers.find(t => t.id === id)?.full_name || null;
  };

  const filtered = selectedGrade ? classrooms.filter(c => c.grade === selectedGrade) : classrooms;

  const toggleSelect = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const toggleSelectAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(c => c.id)));
    }
  };

  const selectedClassrooms = classrooms.filter(c => selected.has(c.id));

  return (
    <main className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-3">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900">Classrooms & QR Codes</h2>
          <p className="text-sm text-slate-500 mt-1">{classrooms.length} classrooms configured</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {selected.size > 0 && (
            <button onClick={() => setShowQR(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors">
              <Printer size={15} /> Print {selected.size} QR
            </button>
          )}
          <button onClick={() => { setSelected(new Set(classrooms.map(c => c.id))); setShowQR(true); }} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-purple-100 text-purple-800 rounded-lg hover:bg-purple-200 transition-colors">
            <Printer size={15} /> Print All
          </button>
          <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <Plus size={15} /> Add Classroom
          </button>
        </div>
      </div>

      {/* Grade filter */}
      <div className="flex gap-1.5 mb-4 overflow-x-auto pb-2">
        <button onClick={() => setSelectedGrade(null)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${!selectedGrade ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
          All ({classrooms.length})
        </button>
        {GRADES.map(g => {
          const count = classrooms.filter(c => c.grade === g).length;
          return (
            <button key={g} onClick={() => setSelectedGrade(g)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${selectedGrade === g ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              Grade {g} ({count})
            </button>
          );
        })}
      </div>

      {/* Select all */}
      <div className="flex items-center gap-2 mb-3">
        <button onClick={toggleSelectAll} className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-blue-600">
          {selected.size === filtered.length && filtered.length > 0 ? <CheckSquare size={16} /> : <Square size={16} />}
          {selected.size > 0 ? `${selected.size} selected` : 'Select for printing'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {loading ? (
          <p className="text-slate-400 col-span-4 text-center py-8">Loading...</p>
        ) : filtered.map((c) => (
          <div key={c.id} className={`bg-white rounded-xl border p-4 transition-shadow hover:shadow-md ${selected.has(c.id) ? 'border-purple-400 ring-1 ring-purple-200' : 'border-slate-200'}`}>
            <div className="flex items-start justify-between">
              <button onClick={() => toggleSelect(c.id)} className="mr-2 mt-0.5 text-slate-400 hover:text-purple-600">
                {selected.has(c.id) ? <CheckSquare size={18} className="text-purple-600" /> : <Square size={18} />}
              </button>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-900">{c.display_name}</p>
                <p className="text-xs text-slate-500 mt-0.5">Code: {c.room_code}</p>
                {c.primary_subject && <p className="text-xs text-blue-600 mt-0.5">Subject: {c.primary_subject}</p>}
                {c.assigned_teacher_id && (
                  <p className="text-xs text-green-600 mt-0.5">Teacher: {getTeacherName(c.assigned_teacher_id)}</p>
                )}
              </div>
              <div className="flex gap-1 ml-2">
                <button onClick={() => setShowEdit(c)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"><Pencil size={14} /></button>
                <button onClick={() => handleDelete(c.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={14} /></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <Modal title="Add Classroom" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Section</label>
              <select value={form.section} onChange={e => {
                const sec = e.target.value;
                setForm({...form, section: sec, grade: 0, classLabel: '', room_code: '', display_name: ''});
              }} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Junior Secondary">Junior Secondary (Grades 6-9)</option>
                <option value="Senior Secondary (O/L)">Senior Secondary O/L (Grades 10-11)</option>
                <option value="Collegiate (A/L)">Collegiate A/L (Grades 12-13)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Grade</label>
              <select value={form.grade} onChange={e => {
                const g = parseInt(e.target.value);
                setForm({...form, grade: g, room_code: g ? autoRoomCode(g, form.classLabel) : '', display_name: g ? autoDisplayName(g, form.classLabel) : ''});
              }} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value={0}>-- Select Grade --</option>
                {GRADES.filter(g => {
                  if (form.section === 'Junior Secondary') return g >= 6 && g <= 9;
                  if (form.section === 'Senior Secondary (O/L)') return g >= 10 && g <= 11;
                  if (form.section === 'Collegiate (A/L)') return g >= 12 && g <= 13;
                  return true;
                }).map(g => <option key={g} value={g}>Grade {g}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Class (e.g., A, B, Physical Science)</label>
              <input type="text" value={form.classLabel} onChange={e => {
                const label = e.target.value;
                setForm({...form, classLabel: label, room_code: autoRoomCode(form.grade, label), display_name: autoDisplayName(form.grade, label)});
              }} placeholder="e.g., A, B, Commerce (leave empty if only one class)" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-500 mb-1 text-xs">Room Code (auto-generated, editable)</label>
              <input type="text" value={form.room_code} onChange={e => setForm({...form, room_code: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50 text-slate-600" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-500 mb-1 text-xs">Display Name (auto-generated, editable)</label>
              <input type="text" value={form.display_name} onChange={e => setForm({...form, display_name: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50 text-slate-600" />
            </div>
            <button type="submit" disabled={isSaving || !form.grade} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              {isSaving ? 'Saving...' : 'Create'}
            </button>
          </form>
        </Modal>
      )}

      {/* Edit Modal */}
      {showEdit && (
        <Modal title={`Edit - ${showEdit.display_name}`} onClose={() => setShowEdit(null)}>
          <form onSubmit={handleEdit} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Section</label>
              <select value={editForm.section} onChange={e => {
                const sec = e.target.value;
                setEditForm({...editForm, section: sec, grade: 0, classLabel: '', room_code: '', display_name: ''});
              }} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Junior Secondary">Junior Secondary (Grades 6-9)</option>
                <option value="Senior Secondary (O/L)">Senior Secondary O/L (Grades 10-11)</option>
                <option value="Collegiate (A/L)">Collegiate A/L (Grades 12-13)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Grade</label>
              <select value={editForm.grade} onChange={e => {
                const g = parseInt(e.target.value);
                setEditForm({...editForm, grade: g, room_code: g ? autoRoomCode(g, editForm.classLabel) : '', display_name: g ? autoDisplayName(g, editForm.classLabel) : ''});
              }} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value={0}>-- Select Grade --</option>
                {GRADES.filter(g => {
                  if (editForm.section === 'Junior Secondary') return g >= 6 && g <= 9;
                  if (editForm.section === 'Senior Secondary (O/L)') return g >= 10 && g <= 11;
                  if (editForm.section === 'Collegiate (A/L)') return g >= 12 && g <= 13;
                  return true;
                }).map(g => <option key={g} value={g}>Grade {g}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Class</label>
              <input type="text" value={editForm.classLabel} onChange={e => {
                const label = e.target.value;
                setEditForm({...editForm, classLabel: label, room_code: autoRoomCode(editForm.grade, label), display_name: autoDisplayName(editForm.grade, label)});
              }} placeholder="e.g., A, B, Commerce (leave empty if only one class)" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-500 mb-1 text-xs">Room Code (auto-generated, editable)</label>
              <input type="text" value={editForm.room_code} onChange={e => setEditForm({...editForm, room_code: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50 text-slate-600" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-500 mb-1 text-xs">Display Name (auto-generated, editable)</label>
              <input type="text" value={editForm.display_name} onChange={e => setEditForm({...editForm, display_name: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50 text-slate-600" />
            </div>
            <button type="submit" disabled={isSaving || !editForm.grade} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </Modal>
      )}

      {/* QR Print View */}
      {showQR && <QRPrintSheet classrooms={selectedClassrooms.length > 0 ? selectedClassrooms : classrooms} onClose={() => setShowQR(false)} />}
    </main>
  );
}

function QRPrintSheet({ classrooms, onClose }: { classrooms: Classroom[]; onClose: () => void }) {
  const [qrCodes, setQrCodes] = useState<Record<string, string>>({});

  useEffect(() => {
    async function gen() {
      const codes: Record<string, string> = {};
      for (const c of classrooms) {
        const url = `${window.location.origin}/scan?room=${c.room_code}`;
        codes[c.room_code] = await QRCode.toDataURL(url, { width: 500, margin: 2, errorCorrectionLevel: 'H' });
      }
      setQrCodes(codes);
    }
    gen();
  }, [classrooms]);

  return (
    <div className="fixed inset-0 z-50 bg-white overflow-y-auto">
      <div className="p-4 flex items-center justify-between print:hidden sticky top-0 bg-white border-b z-10">
        <h2 className="font-bold text-lg">QR Codes - {classrooms.length} Classrooms</h2>
        <div className="flex gap-2">
          <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">Print</button>
          <button onClick={onClose} className="px-4 py-2 bg-slate-100 rounded-lg text-sm">Close</button>
        </div>
      </div>
      <div className="qr-print-pages">
        {classrooms.map((c) => (
          <div key={c.id} className="qr-page flex flex-col items-center justify-between min-h-screen p-10 text-center" style={{ pageBreakAfter: 'always' }}>
            {/* School Header */}
            <div className="pt-4">
              <h2 className="text-lg font-bold text-slate-800 tracking-wide uppercase">BT/KK/Palchenai Tamil Maha Vidyalayam</h2>
              <div className="w-24 h-0.5 bg-slate-300 mx-auto mt-2" />
            </div>

            {/* Main Content */}
            <div className="flex-1 flex flex-col items-center justify-center">
              <h1 className="text-4xl lg:text-5xl font-black text-slate-900 uppercase tracking-wide mb-8">
                {c.display_name}
              </h1>
              {qrCodes[c.room_code] && (
                <img src={qrCodes[c.room_code]} alt={c.room_code} className="w-72 h-72 lg:w-96 lg:h-96 mx-auto" style={{ imageRendering: 'pixelated' }} />
              )}
            </div>

            {/* Instructions Footer */}
            <div className="pb-4 w-full max-w-md">
              <div className="border-2 border-slate-800 rounded-xl overflow-hidden">
                <div className="bg-slate-800 text-white px-4 py-2 text-center">
                  <p className="text-sm font-bold tracking-wide uppercase">How to Mark Attendance</p>
                </div>
                <div className="p-4 space-y-3">
                  <div className="flex gap-3 items-start">
                    <div className="w-7 h-7 rounded-full bg-green-600 text-white flex items-center justify-center text-xs font-bold shrink-0">IN</div>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-slate-800">Check In</p>
                      <p className="text-xs text-slate-500 mt-0.5">Open App → Scan QR Code → Select Subject → Check In</p>
                    </div>
                  </div>
                  <div className="border-t border-dashed border-slate-200" />
                  <div className="flex gap-3 items-start">
                    <div className="w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center text-xs font-bold shrink-0">OUT</div>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-slate-800">Check Out</p>
                      <p className="text-xs text-slate-500 mt-0.5">Tap Active Session on Home Screen → Add Note → Check Out</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-lg text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"><X size={18} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, required }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} required={required} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
    </div>
  );
}
