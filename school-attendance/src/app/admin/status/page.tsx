'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase-client';
import type { Classroom, AttendanceLog } from '@/lib/types';
import { Phone, RefreshCw } from 'lucide-react';

const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

export default function LiveStatusPage() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [activeLogs, setActiveLogs] = useState<AttendanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const fetchData = useCallback(async () => {
    try {
      const supabase = createClient();

      const { data: rooms } = await supabase.from('classrooms').select('*').order('grade').order('room_code');
      if (rooms) setClassrooms(rooms);

      const { data: logs } = await supabase
        .from('attendance_logs')
        .select('*, profiles(full_name, staff_id, phone), classrooms(display_name, grade)')
        .eq('status', 'active');

      if (logs) {
        setActiveLogs(logs.map((l: Record<string, unknown>) => ({
          ...l,
          teacher_name: (l.profiles as Record<string, string>)?.full_name,
          teacher_staff_id: (l.profiles as Record<string, string>)?.staff_id,
          teacher_phone: (l.profiles as Record<string, string>)?.phone,
        })) as unknown as AttendanceLog[]);
      }

      setLastRefresh(new Date());
    } catch (e) {
      console.error('Failed to fetch status:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 15000); // Refresh every 15 seconds
    return () => clearInterval(interval);
  }, [fetchData]);

  const getActiveLog = (roomCode: string) => {
    return activeLogs.find(l => l.room_code === roomCode);
  };

  if (loading) {
    return <div className="p-4 text-center text-slate-400">Loading live status...</div>;
  }

  return (
    <main className="p-4 lg:p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900">Live Status Board</h2>
          <p className="text-sm text-slate-500 mt-1">Real-time classroom occupancy across Grades 6-13</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Summary stats */}
          <div className="hidden md:flex items-center gap-4 mr-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-green-600">{activeLogs.length}</p>
              <p className="text-xs text-slate-500">Active</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-red-500">{classrooms.length - activeLogs.length}</p>
              <p className="text-xs text-slate-500">Unattended</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-slate-700">{classrooms.length}</p>
              <p className="text-xs text-slate-500">Total</p>
            </div>
          </div>
          <span className="text-xs text-slate-400">
            Updated {lastRefresh.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <button onClick={fetchData} className="p-2 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex gap-4 mb-6 text-sm">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-green-500" /> Active</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-red-400" /> Unattended</span>
      </div>

      {/* Grid grouped by grade */}
      {GRADES.map(grade => {
        const gradeRooms = classrooms.filter(c => c.grade === grade);
        if (gradeRooms.length === 0) return null;

        const activeCount = gradeRooms.filter(r => activeLogs.some(l => l.room_code === r.room_code)).length;

        return (
          <div key={grade} className="mb-8">
            <div className="flex items-center gap-3 mb-3">
              <h3 className="text-sm lg:text-base font-bold text-slate-700">Grade {grade}</h3>
              <span className="text-xs text-slate-400">{activeCount}/{gradeRooms.length} active</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {gradeRooms.map(room => {
                const log = getActiveLog(room.room_code);
                const isActive = !!log;

                return (
                  <div
                    key={room.id}
                    className={`rounded-xl border p-4 transition-shadow hover:shadow-md ${
                      isActive
                        ? 'bg-green-50 border-green-200'
                        : 'bg-red-50 border-red-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-sm text-slate-900">{room.display_name}</p>
                      {isActive ? (
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-green-700">
                          <span className="relative flex h-3 w-3">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500" />
                          </span>
                          Active
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-xs font-medium text-red-500">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                          Empty
                        </span>
                      )}
                    </div>

                    {isActive && log ? (
                      <div className="mt-2.5 space-y-1.5">
                        <p className="text-sm text-slate-700 font-medium">{log.teacher_name}</p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{log.subject}</span>
                          {log.period_type === 'relief' && (
                            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">Relief</span>
                          )}
                          {log.period_type === 'double_period' && (
                            <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">Double</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          In since {new Date(log.check_in_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-2.5">
                        <p className="text-xs text-red-600 font-medium">No teacher assigned</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </main>
  );
}
