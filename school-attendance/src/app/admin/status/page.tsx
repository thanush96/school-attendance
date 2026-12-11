'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase-client';
import type { Classroom, AttendanceLog } from '@/lib/types';
import { RefreshCw, Users, BookOpen, Clock, GraduationCap } from 'lucide-react';

const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

function elapsedMins(checkInAt: string) {
  return Math.floor((Date.now() - new Date(checkInAt).getTime()) / 60000);
}

export default function LiveStatusPage() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [activeLogs, setActiveLogs] = useState<AttendanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [, setTick] = useState(0);

  const fetchData = useCallback(async () => {
    try {
      const supabase = createClient();

      const { data: rooms } = await supabase.from('classrooms').select('*').order('grade').order('room_code');
      if (rooms) setClassrooms(rooms);

      const { data: logs } = await supabase
        .from('attendance_logs')
        .select('*, profiles(full_name, staff_id, phone, title), classrooms(display_name, grade)')
        .eq('status', 'active');

      if (logs) {
        setActiveLogs(logs.map((l: Record<string, unknown>) => ({
          ...l,
          teacher_name: (l.profiles as Record<string, string>)?.full_name,
          teacher_staff_id: (l.profiles as Record<string, string>)?.staff_id,
          teacher_phone: (l.profiles as Record<string, string>)?.phone,
          teacher_title: (l.profiles as Record<string, string>)?.title,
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
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Tick every 30s to update elapsed times
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const getActiveLog = (roomCode: string) => activeLogs.find(l => l.room_code === roomCode);

  const activeCount = activeLogs.length;
  const emptyCount = classrooms.length - activeCount;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString('en-LK', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-400">Loading live status...</p>
        </div>
      </div>
    );
  }

  return (
    <main className="p-4 lg:p-8">
      {/* School Header */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-900 rounded-2xl p-5 lg:p-6 mb-6 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src="/school-logo.png" alt="School Logo" className="w-10 h-10 lg:w-12 lg:h-12 rounded-lg object-contain bg-white p-0.5" />
              <h1 className="text-lg lg:text-xl font-bold">BT/KK/Palchenai Tamil Maha Vidyalayam</h1>
            </div>
            <p className="text-slate-400 text-sm">{dateStr}</p>
          </div>
          <div className="flex items-center gap-6">
            {/* Stats */}
            <div className="flex items-center gap-5">
              <div className="text-center">
                <div className={`text-3xl font-black ${activeCount > 0 ? 'text-green-400' : 'text-slate-500'}`}>{activeCount}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Active</div>
              </div>
              <div className="w-px h-10 bg-slate-700" />
              <div className="text-center">
                <div className={`text-3xl font-black ${emptyCount > 0 ? 'text-red-400' : 'text-green-400'}`}>{emptyCount}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Empty</div>
              </div>
              <div className="w-px h-10 bg-slate-700" />
              <div className="text-center">
                <div className="text-3xl font-black text-white">{classrooms.length}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Total</div>
              </div>
            </div>
            {/* Refresh */}
            <div className="flex items-center gap-2">
              <div className="text-right">
                <p className="text-xs text-slate-400">{timeStr}</p>
              </div>
              <button onClick={fetchData} className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors">
                <RefreshCw size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stats Cards - Mobile */}
      <div className="grid grid-cols-3 gap-3 mb-6 md:hidden">
        <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-green-600">{activeCount}</p>
          <p className="text-[10px] text-green-700 font-medium uppercase">Active</p>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-red-500">{emptyCount}</p>
          <p className="text-[10px] text-red-600 font-medium uppercase">Empty</p>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-slate-700">{classrooms.length}</p>
          <p className="text-[10px] text-slate-500 font-medium uppercase">Total</p>
        </div>
      </div>

      {/* Classroom Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {classrooms.map(room => {
          const log = getActiveLog(room.room_code);
          const isActive = !!log;

          return (
            <div
              key={room.id}
              className={`rounded-2xl border-2 overflow-hidden transition-all hover:shadow-lg ${
                isActive
                  ? 'border-green-300 bg-white shadow-green-100'
                  : 'border-slate-200 bg-white'
              }`}
            >
              {/* Card Header */}
              <div className={`px-4 py-3 ${isActive ? 'bg-green-500' : 'bg-slate-100'}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen size={14} className={isActive ? 'text-green-100' : 'text-slate-400'} />
                    <h3 className={`font-bold text-sm ${isActive ? 'text-white' : 'text-slate-700'}`}>{room.display_name}</h3>
                  </div>
                  {isActive ? (
                    <span className="flex items-center gap-1.5">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                      </span>
                      <span className="text-[10px] font-bold text-green-100 uppercase tracking-wider">Live</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Empty</span>
                  )}
                </div>
              </div>

              {/* Card Body */}
              <div className="px-4 py-3">
                {isActive && log ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Users size={13} className="text-slate-400" />
                      <p className="text-sm font-semibold text-slate-800">
                        {(log as unknown as Record<string, string>).teacher_title || ''} {log.teacher_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full font-medium">{log.subject}</span>
                      {log.period_type === 'relief' && (
                        <span className="text-xs bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full font-medium">Relief</span>
                      )}
                      {log.period_type === 'double_period' && (
                        <span className="text-xs bg-purple-100 text-purple-700 px-2.5 py-1 rounded-full font-medium">Double</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock size={12} />
                        Since {new Date(log.check_in_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <span className="text-xs font-bold text-green-600">{elapsedMins(log.check_in_at)} min</span>
                    </div>
                  </div>
                ) : (
                  <div className="py-3 text-center">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2">
                      <Users size={18} className="text-slate-300" />
                    </div>
                    <p className="text-xs text-slate-400 font-medium">No teacher currently</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
