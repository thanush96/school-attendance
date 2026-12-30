'use client';

import { useState, useEffect } from 'react';
import { Download, Filter } from 'lucide-react';
import { Pagination } from '@/components/Pagination';
import * as XLSX from 'xlsx';

interface Visit {
  id: string;
  room_code: string;
  purpose: string;
  notes: string | null;
  remarks: string | null;
  started_at: string;
  ended_at: string | null;
  duration_mins: number | null;
  visitor_name: string;
  visitor_title: string;
  classroom_display_name: string;
  grade: number;
}

export default function VisitLogsPage() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const fetchVisits = async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);

    const res = await fetch(`/api/visits?${params}`);
    if (res.ok) {
      const result = await res.json();
      setVisits(result.data || []);
      setTotal(result.total || 0);
    }
    setLoading(false);
  };

  useEffect(() => { fetchVisits(); }, [page, pageSize, dateFrom, dateTo]);
  useEffect(() => { setPage(1); }, [dateFrom, dateTo]);

  const exportExcel = async () => {
    const params = new URLSearchParams({ export: 'true' });
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    const res = await fetch(`/api/visits?${params}`);
    if (!res.ok) return;
    const { data } = await res.json();

    const sheet = (data || []).map((v: Visit) => ({
      Date: new Date(v.started_at).toLocaleDateString('en-LK'),
      Classroom: v.classroom_display_name || v.room_code,
      Visitor: `${v.visitor_title || ''} ${v.visitor_name}`.trim(),
      Purpose: v.purpose,
      'Start Time': new Date(v.started_at).toLocaleTimeString('en-LK'),
      'End Time': v.ended_at ? new Date(v.ended_at).toLocaleTimeString('en-LK') : 'In Progress',
      'Duration (min)': v.duration_mins || '',
      Notes: v.notes || '',
      Remarks: v.remarks || '',
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), 'Visit Logs');
    XLSX.writeFile(wb, `visit_logs_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <main className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-3">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900">Classroom Visit Logs</h2>
          <p className="text-sm text-slate-500 mt-1">{total} visits recorded</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowFilters(!showFilters)} className={`flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg transition-colors ${showFilters ? 'bg-blue-100 text-blue-800' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
            <Filter size={15} className="text-slate-700" /> Filters
          </button>
          <button onClick={exportExcel} className="flex items-center gap-1.5 px-4 py-2 text-sm bg-green-100 text-green-800 rounded-lg hover:bg-green-200 transition-colors">
            <Download size={15} /> Excel
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6 grid grid-cols-2 gap-4 shadow-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">From</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">To</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Date</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Classroom</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Visitor</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Purpose</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Time</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Duration</th>
                <th className="text-left px-4 lg:px-6 py-3 font-semibold text-slate-600 text-xs uppercase tracking-wider">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="px-6 py-12 text-center text-slate-400">Loading...</td></tr>
              ) : visits.length === 0 ? (
                <tr><td colSpan={7} className="px-6 py-12 text-center text-slate-400">No visit logs yet.</td></tr>
              ) : visits.map(v => (
                <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 lg:px-6 py-3 text-slate-700 whitespace-nowrap tabular-nums">{new Date(v.started_at).toLocaleDateString('en-LK', { month: 'short', day: 'numeric' })}</td>
                  <td className="px-4 lg:px-6 py-3 font-medium text-slate-900">{v.classroom_display_name || v.room_code}</td>
                  <td className="px-4 lg:px-6 py-3 text-slate-700">{v.visitor_title} {v.visitor_name}</td>
                  <td className="px-4 lg:px-6 py-3">
                    <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">{v.purpose}</span>
                  </td>
                  <td className="px-4 lg:px-6 py-3 text-slate-700 whitespace-nowrap tabular-nums">
                    {new Date(v.started_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}
                    {v.ended_at && ` – ${new Date(v.ended_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}`}
                  </td>
                  <td className="px-4 lg:px-6 py-3 tabular-nums">{v.duration_mins != null ? `${v.duration_mins} min` : <span className="text-green-600 font-medium">In progress</span>}</td>
                  <td className="px-4 lg:px-6 py-3 text-xs text-slate-500 max-w-[200px] truncate">{v.remarks || v.notes || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={total} loading={loading} onPageChange={setPage} onPageSizeChange={s => { setPageSize(s); setPage(1); }} />
      </div>
    </main>
  );
}
