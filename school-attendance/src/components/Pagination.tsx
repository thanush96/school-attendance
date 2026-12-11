'use client';

import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  loading?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
}

export function Pagination({
  page,
  pageSize,
  total,
  loading,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 lg:px-6 py-3 border-t border-slate-200 bg-slate-50 text-sm">
      <div className="flex items-center gap-3 text-slate-500">
        <span>
          {total === 0 ? 'No records' : `${from}-${to} of ${total}`}
        </span>
        {loading && <Loader2 size={14} className="animate-spin text-blue-500" />}
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={e => onPageSizeChange(Number(e.target.value))}
            disabled={loading}
            className="border border-slate-300 rounded px-2 py-1 text-xs bg-white disabled:opacity-50"
          >
            {pageSizeOptions.map(s => (
              <option key={s} value={s}>{s} / page</option>
            ))}
          </select>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1 || loading}
          className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
        {totalPages <= 7 ? (
          Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              disabled={loading}
              className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                p === page
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-300 hover:bg-slate-100 disabled:opacity-50'
              }`}
            >
              {p}
            </button>
          ))
        ) : (
          <>
            {[1, 2].map(p => (
              <button key={p} onClick={() => onPageChange(p)} disabled={loading}
                className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${p === page ? 'bg-blue-600 text-white' : 'border border-slate-300 hover:bg-slate-100'}`}>
                {p}
              </button>
            ))}
            {page > 3 && <span className="px-1 text-slate-400">...</span>}
            {page > 2 && page < totalPages - 1 && (
              <button disabled={loading}
                className="w-8 h-8 rounded-lg text-xs font-medium bg-blue-600 text-white">
                {page}
              </button>
            )}
            {page < totalPages - 2 && <span className="px-1 text-slate-400">...</span>}
            {[totalPages - 1, totalPages].filter(p => p > 2).map(p => (
              <button key={p} onClick={() => onPageChange(p)} disabled={loading}
                className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${p === page ? 'bg-blue-600 text-white' : 'border border-slate-300 hover:bg-slate-100'}`}>
                {p}
              </button>
            ))}
          </>
        )}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages || loading}
          className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
