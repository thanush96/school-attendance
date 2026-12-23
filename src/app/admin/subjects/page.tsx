'use client';

import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, X, Loader2, Search } from 'lucide-react';
import { Pagination } from '@/components/Pagination';
import type { Subject } from '@/lib/types';

const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

export default function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState<Subject | null>(null);
  const [filterGrade, setFilterGrade] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);

  const fetchSubjects = async () => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    if (searchTerm) params.set('search', searchTerm);
    if (filterGrade) params.set('grade', String(filterGrade));

    const res = await fetch(`/api/subjects?${params}`);
    if (res.ok) {
      const result = await res.json();
      if (result.data) {
        setSubjects(result.data);
        setTotal(result.total);
      } else {
        setSubjects(Array.isArray(result) ? result : []);
        setTotal(Array.isArray(result) ? result.length : 0);
      }
    }
    setLoading(false);
  };

  useEffect(() => { fetchSubjects(); }, [page, pageSize, filterGrade, searchTerm]);
  useEffect(() => { setPage(1); }, [filterGrade, searchTerm]);

  // Create
  const [form, setForm] = useState({ name: '', code: '', section: 'Junior Secondary', grades: [] as number[] });
  const [isSaving, setIsSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    const res = await fetch('/api/subjects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setShowCreate(false);
      setForm({ name: '', code: '', section: 'Secondary', grades: [] });
      fetchSubjects();
    } else {
      const data = await res.json();
      alert(data.error);
    }
    setIsSaving(false);
  };

  // Edit
  const [editForm, setEditForm] = useState({ name: '', code: '', section: 'Secondary', grades: [] as number[] });

  useEffect(() => {
    if (showEdit) {
      setEditForm({ name: showEdit.name, code: showEdit.code || '', section: showEdit.section, grades: showEdit.grades || [] });
    }
  }, [showEdit]);

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showEdit || isSaving) return;
    setIsSaving(true);
    const res = await fetch('/api/subjects', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: showEdit.id, ...editForm }),
    });
    if (res.ok) {
      setShowEdit(null);
      fetchSubjects();
    } else {
      const data = await res.json();
      alert(data.error);
    }
    setIsSaving(false);
  };

  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const handleDelete = async (subject: Subject) => {
    if (!confirm(`Delete "${subject.name}"?`)) return;
    setIsDeleting(subject.id);
    const res = await fetch('/api/subjects', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: subject.id, name: subject.name }),
    });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error);
    }
    setIsDeleting(null);
    fetchSubjects();
  };

  const toggleGrade = (grades: number[], grade: number) => {
    return grades.includes(grade) ? grades.filter(g => g !== grade) : [...grades, grade].sort((a, b) => a - b);
  };

  const filtered = subjects; // Filtering is now server-side

  return (
    <main className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-3">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900">Subjects Management</h2>
          <p className="text-sm text-slate-500 mt-1">{total} subjects total</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
          <Plus size={15} /> Add Subject
        </button>
      </div>

      {/* Search */}
      <div className="mb-4">
        <div className="relative max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search subjects..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
      </div>

      {/* Grade filter */}
      <div className="flex gap-1.5 mb-6 overflow-x-auto pb-2">
        <button onClick={() => setFilterGrade(null)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${!filterGrade ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
          All
        </button>
        {GRADES.map(g => (
          <button key={g} onClick={() => setFilterGrade(g)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${filterGrade === g ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            Grade {g}
          </button>
        ))}
      </div>

      {/* Subjects Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Subject Name</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Code</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Section</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Applicable Grades</th>
                <th className="px-4 lg:px-6 py-3 text-right font-semibold text-slate-600 text-xs uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-400">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-400">No subjects found.</td></tr>
              ) : filtered.map(s => (
                <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 lg:px-6 py-3 font-medium text-slate-900">{s.name}</td>
                  <td className="px-4 lg:px-6 py-3 text-slate-500 font-mono text-xs">{s.code || '-'}</td>
                  <td className="px-4 lg:px-6 py-3">
                    <span className="text-xs bg-slate-100 px-2 py-0.5 rounded-full text-slate-600">{s.section}</span>
                  </td>
                  <td className="px-4 lg:px-6 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(s.grades || []).map(g => (
                        <span key={g} className="text-xs bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">{g}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 lg:px-6 py-3">
                    <div className="flex gap-1 justify-end">
                      <button onClick={() => setShowEdit(s)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"><Pencil size={15} /></button>
                      <button onClick={() => handleDelete(s)} disabled={isDeleting === s.id} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded disabled:opacity-50">
                        {isDeleting === s.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                      </button>
                    </div>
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
          loading={loading}
          onPageChange={setPage}
          onPageSizeChange={s => { setPageSize(s); setPage(1); }}
        />
      </div>

      {/* Create Modal */}
      {showCreate && (
        <Modal title="Add Subject" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate} className="space-y-4">
            <Field label="Subject Name" value={form.name} onChange={v => setForm({...form, name: v})} required placeholder="e.g., Combined Mathematics" />
            <Field label="Code (optional)" value={form.code} onChange={v => setForm({...form, code: v})} placeholder="e.g., CMATH" />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Section</label>
              <select value={form.section} onChange={e => setForm({...form, section: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Junior Secondary">Junior Secondary (Grades 6-9)</option>
                <option value="Senior Secondary (O/L)">Senior Secondary O/L (Grades 10-11)</option>
                <option value="Collegiate (A/L)">Collegiate A/L (Grades 12-13)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Applicable Grades</label>
              <div className="flex flex-wrap gap-2">
                {GRADES.map(g => (
                  <button key={g} type="button" onClick={() => setForm({...form, grades: toggleGrade(form.grades, g)})}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${form.grades.includes(g) ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                    Grade {g}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" disabled={isSaving} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              {isSaving ? 'Saving...' : 'Create Subject'}
            </button>
          </form>
        </Modal>
      )}

      {/* Edit Modal */}
      {showEdit && (
        <Modal title={`Edit - ${showEdit.name}`} onClose={() => setShowEdit(null)}>
          <form onSubmit={handleEdit} className="space-y-4">
            <Field label="Subject Name" value={editForm.name} onChange={v => setEditForm({...editForm, name: v})} required />
            <Field label="Code" value={editForm.code} onChange={v => setEditForm({...editForm, code: v})} />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Section</label>
              <select value={editForm.section} onChange={e => setEditForm({...editForm, section: e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="Secondary">Secondary</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Applicable Grades</label>
              <div className="flex flex-wrap gap-2">
                {GRADES.map(g => (
                  <button key={g} type="button" onClick={() => setEditForm({...editForm, grades: toggleGrade(editForm.grades, g)})}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${editForm.grades.includes(g) ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                    Grade {g}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" disabled={isSaving} className="w-full py-2 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </Modal>
      )}
    </main>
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

function Field({ label, value, onChange, required, placeholder }: { label: string; value: string; onChange: (v: string) => void; required?: boolean; placeholder?: string }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} required={required} placeholder={placeholder} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
    </div>
  );
}
