'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Upload, Key, Pencil, Download, X, PowerOff, Trash2, Eye, EyeOff, Loader2, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { Profile, BulkUploadRow } from '@/lib/types';
import { Pagination } from '@/components/Pagination';

interface RefCheckResult {
  active_sessions: number;
  assigned_classes: number;
  timetable_slots: number;
}

interface SubjectDef {
  id: string;
  name: string;
  grades: number[];
}

const ALL_GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

export default function UsersPage() {
  // Active tab
  const [activeTab, setActiveTab] = useState<'teachers' | 'admins'>('teachers');

  // ── Teachers tab state ──
  const [tUsers, setTUsers] = useState<Profile[]>([]);
  const [tLoading, setTLoading] = useState(true);
  const [tPage, setTPage] = useState(1);
  const [tPageSize, setTPageSize] = useState(10);
  const [tTotal, setTTotal] = useState(0);
  const [tSearch, setTSearch] = useState('');
  const [tShowDeleted, setTShowDeleted] = useState(false);
  const [tSortBy, setTSortBy] = useState('staff_id');
  const [tSortDir, setTSortDir] = useState<'asc' | 'desc'>('asc');

  // ── Admins & Principals tab state ──
  const [aUsers, setAUsers] = useState<Profile[]>([]);
  const [aLoading, setALoading] = useState(true);
  const [aPage, setAPage] = useState(1);
  const [aPageSize, setAPageSize] = useState(10);
  const [aTotal, setATotal] = useState(0);
  const [aSearch, setASearch] = useState('');
  const [aShowDeleted, setAShowDeleted] = useState(false);

  // ── Shared state ──
  const [allSubjects, setAllSubjects] = useState<SubjectDef[]>([]);
  const [allClassrooms, setAllClassrooms] = useState<{ room_code: string; grade: number }[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [showEdit, setShowEdit] = useState<Profile | null>(null);
  const [showResetPw, setShowResetPw] = useState<Profile | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Admin create/edit modals
  const [showAdminCreate, setShowAdminCreate] = useState(false);
  const [showAdminEdit, setShowAdminEdit] = useState<Profile | null>(null);

  // Disable/Delete confirmation modal state
  const [confirmAction, setConfirmAction] = useState<{ type: 'disable' | 'enable' | 'delete'; user: Profile } | null>(null);
  const [refData, setRefData] = useState<RefCheckResult | null>(null);
  const [refLoading, setRefLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Bulk upload state
  const [bulkData, setBulkData] = useState<BulkUploadRow[]>([]);
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [bulkResults, setBulkResults] = useState<{ username: string; success: boolean; error?: string }[]>([]);

  // Create teacher form - grade/subject cascade state
  const [createSelectedGrades, setCreateSelectedGrades] = useState<number[]>([]);
  const [createSelectedSubjects, setCreateSelectedSubjects] = useState<string[]>([]);
  const [createApprovedClasses, setCreateApprovedClasses] = useState('');

  // Edit teacher form - grade/subject cascade state
  const [editSelectedGrades, setEditSelectedGrades] = useState<number[]>([]);
  const [editSelectedSubjects, setEditSelectedSubjects] = useState<string[]>([]);
  const [editApprovedClasses, setEditApprovedClasses] = useState('');

  // Teacher create form
  const [form, setForm] = useState({
    staff_id: '', title: 'Mr.', full_name: '', username: '', password: '',
    subjects: '', approved_classes: '', phone: '', role: 'teacher',
  });

  // Teacher edit form
  const [editForm, setEditForm] = useState({ title: 'Mr.', full_name: '', role: 'teacher', subjects: '', approved_classes: '', phone: '' });

  // Admin create form
  const [adminForm, setAdminForm] = useState({
    title: 'Mr.', full_name: '', username: '', password: '', role: 'admin',
  });

  // Admin edit form
  const [adminEditForm, setAdminEditForm] = useState({
    title: 'Mr.', full_name: '', username: '', role: 'admin',
  });

  // Reset password
  const [newPw, setNewPw] = useState('');

  // ── Fetch teachers ──
  const fetchTeachers = useCallback(async () => {
    setTLoading(true);
    try {
      const params = new URLSearchParams({
        role: 'teacher',
        page: String(tPage),
        pageSize: String(tPageSize),
        showDeleted: String(tShowDeleted),
        sortBy: tSortBy,
        sortDir: tSortDir,
      });
      if (tSearch.trim()) params.set('search', tSearch.trim());
      const res = await fetch(`/api/admin/users?${params}`);
      if (res.ok) {
        const result = await res.json();
        let users = result.data as Profile[];
        // Numeric sort for staff_id on client side (Supabase sorts as text)
        if (tSortBy === 'staff_id') {
          users = users.sort((a, b) => {
            const na = parseInt(a.staff_id) || 0;
            const nb = parseInt(b.staff_id) || 0;
            return tSortDir === 'asc' ? na - nb : nb - na;
          });
        }
        setTUsers(users);
        setTTotal(result.total);
      }
    } finally {
      setTLoading(false);
    }
  }, [tPage, tPageSize, tShowDeleted, tSearch, tSortBy, tSortDir]);

  // ── Fetch admins & principals ──
  const fetchAdmins = useCallback(async () => {
    setALoading(true);
    try {
      const params = new URLSearchParams({
        role: 'admin',
        page: String(aPage),
        pageSize: String(aPageSize),
        showDeleted: String(aShowDeleted),
      });
      if (aSearch.trim()) params.set('search', aSearch.trim());
      const res = await fetch(`/api/admin/users?${params}`);
      if (res.ok) {
        const result = await res.json();
        setAUsers(result.data);
        setATotal(result.total);
      }
    } finally {
      setALoading(false);
    }
  }, [aPage, aPageSize, aShowDeleted, aSearch]);

  useEffect(() => { fetchTeachers(); }, [fetchTeachers]);
  useEffect(() => { fetchAdmins(); }, [fetchAdmins]);

  useEffect(() => {
    fetch('/api/subjects').then(r => r.json()).then(setAllSubjects);
    fetch('/api/classrooms').then(r => r.json()).then((data: unknown) => {
      setAllClassrooms((Array.isArray(data) ? data : []).flatMap((c: unknown) => {
        if (!c || typeof c !== 'object') return [];
        const classroom = c as Record<string, unknown>;
        return typeof classroom.room_code === 'string' && typeof classroom.grade === 'number'
          ? [{ room_code: classroom.room_code, grade: classroom.grade }]
          : [];
      }));
    });
  }, []);

  // Reset page to 1 when search, showDeleted, or sort changes
  useEffect(() => { setTPage(1); }, [tSearch, tShowDeleted, tSortBy, tSortDir]);
  useEffect(() => { setAPage(1); }, [aSearch, aShowDeleted]);

  // Sort toggle for teacher table headers
  const handleTeacherSort = (col: string) => {
    if (tSortBy === col) {
      setTSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setTSortBy(col);
      setTSortDir('asc');
    }
  };

  const SortArrow = ({ col }: { col: string }) => (
    <span className="ml-1 inline-block w-3 text-[10px]">
      {tSortBy === col ? (tSortDir === 'asc' ? '↑' : '↓') : ''}
    </span>
  );

  // Helper: map selected grade numbers to classroom room_codes
  const gradesToRoomCodes = (grades: number[]): string[] => {
    return allClassrooms
      .filter(c => grades.includes(c.grade))
      .map(c => c.room_code);
  };

  // Helper: infer grade numbers from room_codes
  const roomCodesToGrades = (roomCodes: string[]): number[] => {
    const grades = new Set<number>();
    roomCodes.forEach(rc => {
      const c = allClassrooms.find(cl => cl.room_code === rc);
      if (c) grades.add(c.grade);
    });
    return Array.from(grades).sort((a, b) => a - b);
  };

  // Helper: get subjects filtered by selected grades
  const getFilteredSubjects = (selectedGrades: number[]) => {
    if (selectedGrades.length === 0) return [];
    return allSubjects.filter(s => s.grades.some(g => selectedGrades.includes(g)));
  };

  // Helper: infer grades from subject names using allSubjects data
  const inferGradesFromSubjects = (subjectNames: string[]): number[] => {
    const grades = new Set<number>();
    subjectNames.forEach(name => {
      const found = allSubjects.find(s => s.name === name);
      if (found) {
        found.grades.forEach(g => grades.add(g));
      }
    });
    return Array.from(grades).sort((a, b) => a - b);
  };

  // ── Create teacher ──
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          subjects: createSelectedSubjects,
          approved_classes: gradesToRoomCodes(createSelectedGrades),
        }),
      });
      if (res.ok) {
        setShowCreate(false);
        setForm({ staff_id: '', title: 'Mr.', full_name: '', username: '', password: '', subjects: '', approved_classes: '', phone: '', role: 'teacher' });
        setCreateSelectedGrades([]);
        setCreateSelectedSubjects([]);
        setCreateApprovedClasses('');
        fetchTeachers();
      } else {
        const data = await res.json();
        alert(data.error);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // ── Edit teacher ──
  useEffect(() => {
    if (showEdit) {
      setEditForm({
        title: showEdit.title || 'Mr.',
        full_name: showEdit.full_name,
        role: showEdit.role,
        subjects: showEdit.subjects.join(', '),
        approved_classes: showEdit.approved_classes.join(', '),
        phone: showEdit.phone,
      });
      setEditSelectedSubjects([...showEdit.subjects]);
      setEditApprovedClasses(showEdit.approved_classes.join(', '));
      // Initialize grades from stored approved_classes (room_codes → grades)
      // Fall back to inferring from subjects if approved_classes is empty (legacy data)
      const storedGrades = roomCodesToGrades(showEdit.approved_classes);
      setEditSelectedGrades(storedGrades.length > 0 ? storedGrades : inferGradesFromSubjects(showEdit.subjects));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showEdit, allSubjects]);

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showEdit || !editForm.full_name.trim()) return;
    if (isSaving) return;
    setIsSaving(true);
    try {
      const roleChanged = editForm.role !== showEdit.role;
      const payload: Record<string, unknown> = {
        user_id: showEdit.id,
        title: editForm.title,
        full_name: editForm.full_name,
        role: editForm.role,
        phone: editForm.phone,
      };
      // Only send subjects/grades for teacher role
      if (editForm.role === 'teacher') {
        payload.subjects = editSelectedSubjects;
        payload.approved_classes = gradesToRoomCodes(editSelectedGrades);
      } else {
        // Changing to admin/principal - clear teacher fields
        payload.subjects = [];
        payload.approved_classes = [];
      }
      await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setShowEdit(null);
      // Refresh both tabs if role changed
      fetchTeachers();
      if (roleChanged) fetchAdmins();
    } finally {
      setIsSaving(false);
    }
  };

  // ── Create admin/principal ──
  const handleAdminCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: adminForm.title,
          full_name: adminForm.full_name,
          username: adminForm.username,
          password: adminForm.password,
          role: adminForm.role,
          staff_id: '',
          subjects: [],
          approved_classes: [],
          phone: '',
        }),
      });
      if (res.ok) {
        setShowAdminCreate(false);
        setAdminForm({ title: 'Mr.', full_name: '', username: '', password: '', role: 'admin' });
        fetchAdmins();
      } else {
        const data = await res.json();
        alert(data.error);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // ── Edit admin/principal ──
  useEffect(() => {
    if (showAdminEdit) {
      setAdminEditForm({
        title: showAdminEdit.title || 'Mr.',
        full_name: showAdminEdit.full_name,
        username: showAdminEdit.username,
        role: showAdminEdit.role,
      });
    }
  }, [showAdminEdit]);

  const handleAdminEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showAdminEdit) return;
    if (isSaving) return;
    setIsSaving(true);
    try {
      await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: showAdminEdit.id,
          title: adminEditForm.title,
          full_name: adminEditForm.full_name,
          username: adminEditForm.username,
          role: adminEditForm.role,
          subjects: [],
          approved_classes: [],
          phone: '',
        }),
      });
      setShowAdminEdit(null);
      fetchAdmins();
    } finally {
      setIsSaving(false);
    }
  };

  // ── Reset password ──
  const handleResetPw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showResetPw) return;
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/users/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: showResetPw.id, new_password: newPw }),
      });
      if (res.ok) {
        setShowResetPw(null);
        setNewPw('');
      } else {
        const data = await res.json();
        alert(data.error);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // ── Disable / Enable / Delete handlers ──
  const openConfirmAction = async (type: 'disable' | 'enable' | 'delete', user: Profile) => {
    setConfirmAction({ type, user });
    setRefData(null);
    setRefLoading(true);
    try {
      const res = await fetch(`/api/admin/users/check-refs?teacher_id=${user.id}`);
      if (res.ok) {
        setRefData(await res.json());
      }
    } catch {
      // If ref check fails, still allow the action
    }
    setRefLoading(false);
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    if (isSaving) return;
    setIsSaving(true);
    setActionLoading(true);
    try {
      if (confirmAction.type === 'delete') {
        const res = await fetch('/api/admin/users/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: confirmAction.user.id }),
        });
        if (!res.ok) {
          const data = await res.json();
          alert(data.error || 'Failed to delete user');
        }
      } else {
        const disable = confirmAction.type === 'disable';
        const res = await fetch('/api/admin/users/disable', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: confirmAction.user.id, disable }),
        });
        if (!res.ok) {
          const data = await res.json();
          alert(data.error || `Failed to ${disable ? 'disable' : 'enable'} user`);
        }
      }
    } catch {
      alert('Network error');
    } finally {
      setIsSaving(false);
      setActionLoading(false);
      setConfirmAction(null);
      setRefData(null);
      fetchTeachers();
      fetchAdmins();
    }
  };

  // ── Bulk upload (teachers only) ──
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<BulkUploadRow>(sheet);

    const errors: string[] = [];
    rows.forEach((row, i) => {
      if (!row.staff_id) errors.push(`Row ${i + 2}: Missing staff_id`);
      if (!row.full_name) errors.push(`Row ${i + 2}: Missing full_name`);
      if (!row.username) errors.push(`Row ${i + 2}: Missing username`);
      if (!row.password) errors.push(`Row ${i + 2}: Missing password`);
    });

    setBulkErrors(errors);
    setBulkData(rows);
    setBulkResults([]);
    setShowBulk(true);
  };

  const handleBulkImport = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/users/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ users: bulkData }),
      });
      const data = await res.json();
      setBulkResults(data.results || []);
      fetchTeachers();
    } finally {
      setIsSaving(false);
    }
  };

  const downloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      { staff_id: 'T001', full_name: 'John Smith', username: 'jsmith', password: 'temp123', subjects: 'Mathematics,Science', approved_classes: '6A,6B,7A', phone: '0771234567', role: 'teacher' },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Teachers');
    XLSX.writeFile(wb, 'teacher_upload_template.xlsx');
  };

  // Toggle helpers for grade/subject pills
  const toggleGrade = (grade: number, selectedGrades: number[], setSelectedGrades: (g: number[]) => void, selectedSubjects: string[], setSelectedSubjects: (s: string[]) => void) => {
    let newGrades: number[];
    if (selectedGrades.includes(grade)) {
      newGrades = selectedGrades.filter(g => g !== grade);
    } else {
      newGrades = [...selectedGrades, grade].sort((a, b) => a - b);
    }
    setSelectedGrades(newGrades);
    const validSubjects = allSubjects.filter(s => s.grades.some(g => newGrades.includes(g))).map(s => s.name);
    setSelectedSubjects(selectedSubjects.filter(s => validSubjects.includes(s)));
  };

  const toggleSubject = (name: string, selectedSubjects: string[], setSelectedSubjects: (s: string[]) => void) => {
    if (selectedSubjects.includes(name)) {
      setSelectedSubjects(selectedSubjects.filter(s => s !== name));
    } else {
      setSelectedSubjects([...selectedSubjects, name]);
    }
  };

  // Reusable Grade + Subject cascade picker
  const GradeSubjectPicker = ({
    selectedGrades, setSelectedGrades, selectedSubjects, setSelectedSubjects,
  }: {
    selectedGrades: number[];
    setSelectedGrades: (g: number[]) => void;
    selectedSubjects: string[];
    setSelectedSubjects: (s: string[]) => void;
  }) => {
    const filtered = getFilteredSubjects(selectedGrades);
    return (
      <>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Grades</label>
          <div className="flex flex-wrap gap-2">
            {ALL_GRADES.map(g => (
              <button
                key={g}
                type="button"
                onClick={() => toggleGrade(g, selectedGrades, setSelectedGrades, selectedSubjects, setSelectedSubjects)}
                className={`px-3 py-1.5 text-sm rounded-full border font-medium transition-colors ${
                  selectedGrades.includes(g)
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400 hover:text-blue-600'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Subjects</label>
          {selectedGrades.length === 0 ? (
            <p className="text-xs text-slate-400">Select at least one grade to see subjects.</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-slate-400">No subjects found for the selected grades.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {filtered.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSubject(s.name, selectedSubjects, setSelectedSubjects)}
                  className={`px-3 py-1.5 text-sm rounded-full border font-medium transition-colors ${
                    selectedSubjects.includes(s.name)
                      ? 'bg-green-600 text-white border-green-600'
                      : 'bg-white text-slate-600 border-slate-300 hover:border-green-400 hover:text-green-600'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </>
    );
  };

  return (
    <main className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-3">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900">User Management</h2>
          <p className="text-sm text-slate-500 mt-1">
            {activeTab === 'teachers' ? `${tTotal} teachers found` : `${aTotal} admins & principals found`}
          </p>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('teachers')}
          className={`px-5 py-2 text-sm font-medium rounded-full transition-colors ${
            activeTab === 'teachers'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Teachers
        </button>
        <button
          onClick={() => setActiveTab('admins')}
          className={`px-5 py-2 text-sm font-medium rounded-full transition-colors ${
            activeTab === 'admins'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Admins &amp; Principals
        </button>
      </div>

      {/* ════════════════════════════════════════════════════════════════════
          TEACHERS TAB
         ════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'teachers' && (
        <>
          {/* Toolbar */}
          <div className="flex flex-wrap gap-2 items-center mb-4">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search teachers..."
                value={tSearch}
                onChange={e => setTSearch(e.target.value)}
                className="pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none w-48"
              />
            </div>
            <button
              onClick={() => setTShowDeleted(!tShowDeleted)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg transition-colors ${tShowDeleted ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {tShowDeleted ? <EyeOff size={15} /> : <Eye size={15} />}
              {tShowDeleted ? 'Hide Deleted' : 'Show Deleted'}
            </button>
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">
              <Download size={15} /> Template
            </button>
            <label className="flex items-center gap-1.5 px-4 py-2 text-sm bg-amber-100 text-amber-800 rounded-lg hover:bg-amber-200 cursor-pointer transition-colors">
              <Upload size={15} /> Bulk Upload
              <input ref={fileInputRef} type="file" accept=".xlsx,.csv" onChange={handleFileUpload} className="hidden" />
            </label>
            <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
              <Plus size={15} /> Add Teacher
            </button>
          </div>

          {/* Teachers Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {[
                      { key: 'staff_id', label: 'Staff ID' },
                      { key: 'full_name', label: 'Name' },
                      { key: 'username', label: 'Username' },
                      { key: 'role', label: 'Role / Status' },
                    ].map(({ key, label }) => (
                      <th
                        key={key}
                        onClick={() => handleTeacherSort(key)}
                        className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider cursor-pointer hover:text-blue-600 select-none"
                        aria-sort={tSortBy === key ? (tSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      >
                        {label}<SortArrow col={key} />
                      </th>
                    ))}
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Subjects</th>
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Grades</th>
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Phone</th>
                    <th className="px-4 lg:px-6 py-3 text-right font-semibold text-slate-600 text-xs uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tLoading ? (
                    <tr><td colSpan={8} className="px-6 py-12 text-center text-slate-400">Loading...</td></tr>
                  ) : tUsers.length === 0 ? (
                    <tr><td colSpan={8} className="px-6 py-12 text-center text-slate-400">No teachers yet. Click &quot;Add Teacher&quot; to create one.</td></tr>
                  ) : tUsers.map((u) => (
                    <tr key={u.id} className={`hover:bg-slate-50 transition-colors ${u.is_deleted ? 'opacity-50' : !u.is_active ? 'bg-slate-50/50' : ''}`}>
                      <td className="px-4 lg:px-6 py-3 font-mono text-xs text-slate-700">{u.staff_id}</td>
                      <td className="px-4 lg:px-6 py-3 font-medium text-slate-900">{u.title ? `${u.title} ` : ''}{u.full_name}</td>
                      <td className="px-4 lg:px-6 py-3 text-slate-500">{u.username}</td>
                      <td className="px-4 lg:px-6 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-blue-100 text-blue-700">
                            {u.role}
                          </span>
                          {u.is_deleted ? (
                            <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-red-100 text-red-700">Deleted</span>
                          ) : u.is_active ? (
                            <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-green-100 text-green-700">Active</span>
                          ) : (
                            <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-orange-100 text-orange-700">Disabled</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 lg:px-6 py-3 text-xs text-slate-500 max-w-[200px]">
                        <div className="flex flex-wrap gap-1">
                          {u.subjects.map(s => (
                            <span key={s} className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{s}</span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 lg:px-6 py-3 text-xs text-slate-500 max-w-[200px]">
                        <div className="flex flex-wrap gap-1">
                          {(() => {
                            const grades = new Set<number>();
                            (u.approved_classes || []).forEach(rc => {
                              const c = allClassrooms.find(cl => cl.room_code === rc);
                              if (c) grades.add(c.grade);
                            });
                            return Array.from(grades).sort((a, b) => a - b).map(g => (
                              <span key={g} className="bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">{g}</span>
                            ));
                          })()}
                        </div>
                      </td>
                      <td className="px-4 lg:px-6 py-3 text-xs text-slate-500">{u.phone}</td>
                      <td className="px-4 lg:px-6 py-3">
                        <div className="flex gap-1 justify-end">
                          {!u.is_deleted && (
                            <>
                              <button onClick={() => setShowEdit(u)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors" title="Edit">
                                <Pencil size={15} />
                              </button>
                              <button onClick={() => setShowResetPw(u)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors" title="Reset Password">
                                <Key size={15} />
                              </button>
                              <button
                                onClick={() => openConfirmAction(u.is_active ? 'disable' : 'enable', u)}
                                className={`p-1.5 rounded transition-colors ${u.is_active ? 'text-slate-400 hover:text-orange-600 hover:bg-orange-50' : 'text-orange-400 hover:text-green-600 hover:bg-green-50'}`}
                                title={u.is_active ? 'Disable User' : 'Enable User'}
                              >
                                <PowerOff size={15} />
                              </button>
                              <button
                                onClick={() => openConfirmAction('delete', u)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                title="Delete User"
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={tPage}
              pageSize={tPageSize}
              total={tTotal}
              loading={tLoading}
              onPageChange={setTPage}
              onPageSizeChange={(size) => { setTPageSize(size); setTPage(1); }}
            />
          </div>
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════════
          ADMINS & PRINCIPALS TAB
         ════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'admins' && (
        <>
          {/* Toolbar */}
          <div className="flex flex-wrap gap-2 items-center mb-4">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search admins..."
                value={aSearch}
                onChange={e => setASearch(e.target.value)}
                className="pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none w-48"
              />
            </div>
            <button
              onClick={() => setAShowDeleted(!aShowDeleted)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg transition-colors ${aShowDeleted ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {aShowDeleted ? <EyeOff size={15} /> : <Eye size={15} />}
              {aShowDeleted ? 'Hide Deleted' : 'Show Deleted'}
            </button>
            <button onClick={() => setShowAdminCreate(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
              <Plus size={15} /> Add Admin
            </button>
          </div>

          {/* Admins Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Name</th>
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Username</th>
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Role</th>
                    <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Status</th>
                    <th className="px-4 lg:px-6 py-3 text-right font-semibold text-slate-600 text-xs uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {aLoading ? (
                    <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-400">Loading...</td></tr>
                  ) : aUsers.length === 0 ? (
                    <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-400">No admins or principals yet. Click &quot;Add Admin&quot; to create one.</td></tr>
                  ) : aUsers.map((u) => (
                    <tr key={u.id} className={`hover:bg-slate-50 transition-colors ${u.is_deleted ? 'opacity-50' : !u.is_active ? 'bg-slate-50/50' : ''}`}>
                      <td className="px-4 lg:px-6 py-3 font-medium text-slate-900">{u.title ? `${u.title} ` : ''}{u.full_name}</td>
                      <td className="px-4 lg:px-6 py-3 text-slate-500">{u.username}</td>
                      <td className="px-4 lg:px-6 py-3">
                        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${u.role === 'principal' ? 'bg-purple-100 text-purple-700' : 'bg-red-100 text-red-700'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 lg:px-6 py-3">
                        {u.is_deleted ? (
                          <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-red-100 text-red-700">Deleted</span>
                        ) : u.is_active ? (
                          <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-green-100 text-green-700">Active</span>
                        ) : (
                          <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-orange-100 text-orange-700">Disabled</span>
                        )}
                      </td>
                      <td className="px-4 lg:px-6 py-3">
                        <div className="flex gap-1 justify-end">
                          {!u.is_deleted && (
                            <>
                              <button onClick={() => setShowAdminEdit(u)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors" title="Edit">
                                <Pencil size={15} />
                              </button>
                              <button onClick={() => setShowResetPw(u)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors" title="Reset Password">
                                <Key size={15} />
                              </button>
                              <button
                                onClick={() => openConfirmAction(u.is_active ? 'disable' : 'enable', u)}
                                className={`p-1.5 rounded transition-colors ${u.is_active ? 'text-slate-400 hover:text-orange-600 hover:bg-orange-50' : 'text-orange-400 hover:text-green-600 hover:bg-green-50'}`}
                                title={u.is_active ? 'Disable User' : 'Enable User'}
                              >
                                <PowerOff size={15} />
                              </button>
                              <button
                                onClick={() => openConfirmAction('delete', u)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                title="Delete User"
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={aPage}
              pageSize={aPageSize}
              total={aTotal}
              loading={aLoading}
              onPageChange={setAPage}
              onPageSizeChange={(size) => { setAPageSize(size); setAPage(1); }}
            />
          </div>
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════════
          SHARED MODALS
         ════════════════════════════════════════════════════════════════════ */}

      {/* Confirm Disable/Enable/Delete Modal */}
      {confirmAction && (
        <Modal
          title={
            confirmAction.type === 'delete'
              ? `Delete User - ${confirmAction.user.full_name}`
              : confirmAction.type === 'disable'
              ? `Disable User - ${confirmAction.user.full_name}`
              : `Enable User - ${confirmAction.user.full_name}`
          }
          onClose={() => { setConfirmAction(null); setRefData(null); }}
        >
          <div className="space-y-4">
            {confirmAction.type === 'delete' && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                <p className="font-medium">Warning: This action will soft-delete the user. They will no longer be able to log in.</p>
              </div>
            )}
            {confirmAction.type === 'disable' && (
              <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg text-sm text-orange-700">
                <p className="font-medium">This will disable the user account. They will not be able to log in until re-enabled.</p>
              </div>
            )}
            {confirmAction.type === 'enable' && (
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">
                <p className="font-medium">This will re-enable the user account. They will be able to log in again.</p>
              </div>
            )}

            {/* Reference data */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-4 py-2 border-b border-slate-200">
                <p className="text-sm font-medium text-slate-700">Active References</p>
              </div>
              <div className="p-4">
                {refLoading ? (
                  <p className="text-sm text-slate-400">Checking references...</p>
                ) : refData ? (
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Active Sessions</span>
                      <span className={`font-medium ${refData.active_sessions > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                        {refData.active_sessions}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Assigned Classes</span>
                      <span className={`font-medium ${refData.assigned_classes > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                        {refData.assigned_classes}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Timetable Slots</span>
                      <span className={`font-medium ${refData.timetable_slots > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                        {refData.timetable_slots}
                      </span>
                    </div>
                    {(refData.active_sessions > 0 || refData.assigned_classes > 0 || refData.timetable_slots > 0) && (
                      <p className="text-xs text-amber-600 mt-2 pt-2 border-t border-slate-100">
                        This user has active references. Proceeding may affect related data.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">Could not load references.</p>
                )}
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => { setConfirmAction(null); setRefData(null); }}
                className="flex-1 py-2 border border-slate-300 text-slate-700 rounded-lg font-medium hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmAction}
                disabled={isSaving || actionLoading || refLoading}
                className={`flex-1 py-2 text-white rounded-lg font-medium disabled:opacity-50 transition-colors flex items-center justify-center gap-2 ${
                  confirmAction.type === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : confirmAction.type === 'disable'
                    ? 'bg-orange-600 hover:bg-orange-700'
                    : 'bg-green-600 hover:bg-green-700'
                }`}
              >
                {isSaving || actionLoading
                  ? <><Loader2 size={16} className="animate-spin" /> Saving...</>
                  : confirmAction.type === 'delete'
                  ? 'Delete User'
                  : confirmAction.type === 'disable'
                  ? 'Disable User'
                  : 'Enable User'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Create Teacher Modal */}
      {showCreate && (
        <Modal title="Create Teacher" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate} className="space-y-3">
            <Input label="Staff ID" value={form.staff_id} onChange={v => setForm({...form, staff_id: v})} required />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
              <select value={form.title} onChange={e => setForm({...form, title: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Mr.">Mr.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Miss">Miss</option>
                <option value="Ms.">Ms.</option>
                <option value="Rev.">Rev.</option>
              </select>
            </div>
            <Input label="Full Name" value={form.full_name} onChange={v => setForm({...form, full_name: v.toUpperCase()})} required />
            <Input label="Username" value={form.username} onChange={v => setForm({...form, username: v})} required />
            <Input label="Password" value={form.password} onChange={v => setForm({...form, password: v})} type="password" required />
            <GradeSubjectPicker
              selectedGrades={createSelectedGrades}
              setSelectedGrades={setCreateSelectedGrades}
              selectedSubjects={createSelectedSubjects}
              setSelectedSubjects={setCreateSelectedSubjects}
            />
            <Input label="Phone" value={form.phone} onChange={v => setForm({...form, phone: v})} />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
              <select value={form.role} onChange={e => setForm({...form, role: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="teacher">Teacher</option>
              </select>
            </div>
            <button type="submit" disabled={isSaving} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Create'}
            </button>
          </form>
        </Modal>
      )}

      {/* Edit Teacher Modal */}
      {showEdit && (
        <Modal title={`Edit - ${showEdit.full_name}`} onClose={() => setShowEdit(null)}>
          <form onSubmit={handleEdit} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
              <select value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Mr.">Mr.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Miss">Miss</option>
                <option value="Ms.">Ms.</option>
                <option value="Rev.">Rev.</option>
                <option value="Ven.">Ven.</option>
                <option value="Dr.">Dr.</option>
              </select>
            </div>
            <Input label="Full Name" value={editForm.full_name} onChange={v => setEditForm({...editForm, full_name: v.toUpperCase()})} required />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
              <select value={editForm.role} onChange={e => setEditForm({...editForm, role: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="teacher">Teacher</option>
                <option value="principal">Principal</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            {editForm.role === 'teacher' && (
              <GradeSubjectPicker
                selectedGrades={editSelectedGrades}
                setSelectedGrades={setEditSelectedGrades}
                selectedSubjects={editSelectedSubjects}
                setSelectedSubjects={setEditSelectedSubjects}
              />
            )}
            {editForm.role === 'teacher' && (
              <Input label="Phone" value={editForm.phone} onChange={v => setEditForm({...editForm, phone: v})} />
            )}
            {editForm.role !== 'teacher' && editForm.role !== showEdit.role && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                Changing role to <strong>{editForm.role}</strong> will move this user to the Admins & Principals tab and clear their subject/grade assignments.
              </div>
            )}
            <button type="submit" disabled={isSaving || !editForm.full_name.trim()} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Save'}
            </button>
          </form>
        </Modal>
      )}

      {/* Create Admin/Principal Modal */}
      {showAdminCreate && (
        <Modal title="Create Admin / Principal" onClose={() => setShowAdminCreate(false)}>
          <form onSubmit={handleAdminCreate} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
              <select value={adminForm.title} onChange={e => setAdminForm({...adminForm, title: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Mr.">Mr.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Miss">Miss</option>
                <option value="Ms.">Ms.</option>
                <option value="Rev.">Rev.</option>
              </select>
            </div>
            <Input label="Full Name" value={adminForm.full_name} onChange={v => setAdminForm({...adminForm, full_name: v.toUpperCase()})} required />
            <Input label="Username" value={adminForm.username} onChange={v => setAdminForm({...adminForm, username: v})} required />
            <Input label="Password" value={adminForm.password} onChange={v => setAdminForm({...adminForm, password: v})} type="password" required />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
              <select value={adminForm.role} onChange={e => setAdminForm({...adminForm, role: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="admin">Admin</option>
                <option value="principal">Principal</option>
              </select>
            </div>
            <button type="submit" disabled={isSaving} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Create'}
            </button>
          </form>
        </Modal>
      )}

      {/* Edit Admin/Principal Modal */}
      {showAdminEdit && (
        <Modal title={`Edit - ${showAdminEdit.full_name}`} onClose={() => setShowAdminEdit(null)}>
          <form onSubmit={handleAdminEdit} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
              <select value={adminEditForm.title} onChange={e => setAdminEditForm({...adminEditForm, title: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Mr.">Mr.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Miss">Miss</option>
                <option value="Ms.">Ms.</option>
                <option value="Rev.">Rev.</option>
              </select>
            </div>
            <Input label="Full Name" value={adminEditForm.full_name} onChange={v => setAdminEditForm({...adminEditForm, full_name: v.toUpperCase()})} required />
            <Input label="Username" value={adminEditForm.username} onChange={v => setAdminEditForm({...adminEditForm, username: v})} required />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
              <select value={adminEditForm.role} onChange={e => setAdminEditForm({...adminEditForm, role: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="admin">Admin</option>
                <option value="principal">Principal</option>
              </select>
            </div>
            <button type="submit" disabled={isSaving} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Save'}
            </button>
          </form>
        </Modal>
      )}

      {/* Reset Password Modal (shared) */}
      {showResetPw && (
        <Modal title={`Reset Password - ${showResetPw.full_name}`} onClose={() => { setShowResetPw(null); setNewPw(''); }}>
          <form onSubmit={handleResetPw} className="space-y-3">
            <Input label="New Password" value={newPw} onChange={setNewPw} type="password" required />
            <button type="submit" disabled={isSaving} className="w-full py-2 bg-amber-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Reset Password'}
            </button>
          </form>
        </Modal>
      )}

      {/* Bulk Upload Modal (teachers only) */}
      {showBulk && (
        <Modal title="Bulk Upload Preview" onClose={() => setShowBulk(false)} wide>
          {bulkErrors.length > 0 && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <p className="font-medium">Validation Errors:</p>
              {bulkErrors.map((e, i) => <p key={i}>{e}</p>)}
            </div>
          )}
          {bulkResults.length > 0 && (
            <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-sm">
              {bulkResults.map((r, i) => (
                <p key={i} className={r.success ? 'text-green-700' : 'text-red-700'}>
                  {r.username}: {r.success ? 'Created' : r.error}
                </p>
              ))}
            </div>
          )}
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50"><tr>
                {['staff_id','full_name','username','password','subjects','approved_classes','phone','role'].map(h => (
                  <th key={h} className="text-left px-2 py-1">{h}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {bulkData.map((row, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1">{row.staff_id}</td>
                    <td className="px-2 py-1">{row.full_name}</td>
                    <td className="px-2 py-1">{row.username}</td>
                    <td className="px-2 py-1">***</td>
                    <td className="px-2 py-1">{row.subjects}</td>
                    <td className="px-2 py-1">{row.approved_classes}</td>
                    <td className="px-2 py-1">{row.phone}</td>
                    <td className="px-2 py-1">{row.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={handleBulkImport}
            disabled={bulkErrors.length > 0 || isSaving}
            className="mt-4 w-full py-2 bg-green-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isSaving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : `Import ${bulkData.length} Users`}
          </button>
        </Modal>
      )}
    </main>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 className="font-semibold text-lg text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"><X size={18} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type = 'text', required }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        required={required}
        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
      />
    </div>
  );
}
