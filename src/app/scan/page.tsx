'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { db, type CachedClassroom, type CachedPeriod, type ActiveSession, type CachedTimetableSlot } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { generateUUID, getCurrentPeriod, elapsedMinutes, formatTime } from '@/lib/utils';
import {
  DEFAULT_SINGLE_PERIOD_DURATION_MINS,
  isTimeWithinRange,
  timeToMinutes,
  timetableDurationMins,
} from '@/lib/session-duration';
import { ArrowLeft, Check, Clock, AlertTriangle, AlertCircle, CheckCircle2 } from 'lucide-react';

const MISMATCH_REASONS = [
  { key: 'relief', label: 'Relief', desc: 'Covering an absent teacher' },
  { key: 'room_change', label: 'Room Change / Correction', desc: 'Correcting a room change or QR scan' },
  { key: 'swap', label: 'Swap', desc: 'Exchanged period with another teacher' },
  { key: 'extra_class', label: 'Extra Class', desc: 'Revision / catch-up' },
  { key: 'practical', label: 'Practical / Lab', desc: 'Lab or practical session' },
  { key: 'exam', label: 'Exam / Supervision', desc: 'Exam duty' },
  { key: 'other', label: 'Other', desc: '' },
];

export default function ScanPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen min-h-[100dvh] bg-slate-50 flex items-center justify-center">
          <div className="animate-pulse text-slate-400">Loading...</div>
        </div>
      }
    >
      <ScanContent />
    </Suspense>
  );
}

function ScanContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { profile } = useProfile();

  const roomCode = searchParams.get('room') || '';
  const action = searchParams.get('action') || 'checkin';
  const sessionId = searchParams.get('session') || '';
  const isSwitch = searchParams.get('switch') === '1';

  const [classroom, setClassroom] = useState<CachedClassroom | null>(null);
  const [periods, setPeriods] = useState<CachedPeriod[]>([]);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [lessonNote, setLessonNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState('');
  const lastTapRef = useRef(0);

  // Conflict detection
  const [conflictSession, setConflictSession] = useState<ActiveSession | null>(null);
  const [showConflict, setShowConflict] = useState(false);

  // Timetable & grade validation state
  const [approvedGradeNames, setApprovedGradeNames] = useState<string[]>([]);
  const [timetableMatch, setTimetableMatch] = useState<'exact' | 'mismatch' | 'free' | 'unmatched' | null>(null);
  const [scheduledSlot, setScheduledSlot] = useState<CachedTimetableSlot | null>(null);
  const [mismatchReason, setMismatchReason] = useState(isSwitch ? 'room_change' : '');
  const isApprovedGrade = !profile || !classroom ||
    (profile.approved_classes || []).length === 0 ||
    profile.approved_classes.includes(classroom.room_code);
  const effectiveMismatchReason = mismatchReason || (!isApprovedGrade ? 'relief' : '');
  const needsReason = !isApprovedGrade || timetableMatch === 'mismatch' || timetableMatch === 'free' ||
    (isSwitch && timetableMatch !== 'exact');
  const isWeekend = [0, 6].includes(new Date().getDay());
  const hasNoTimetableMatch = timetableMatch === 'unmatched' ||
    (timetableMatch === null && (isWeekend || (Boolean(roomCode) && !classroom)));

  // Load classroom, periods, timetable from IndexedDB
  useEffect(() => {
    async function load() {
      const rooms = await db.classrooms.where('room_code').equals(roomCode).toArray();
      if (rooms.length > 0) setClassroom(rooms[0]);

      const p = await db.periods.orderBy('period_number').toArray();
      setPeriods(p);

      if (action === 'checkin') {
        const allSessions = await db.activeSessions.toArray();
        const otherSession = allSessions.find(s => s.room_code !== roomCode);
        if (otherSession) {
          setConflictSession(otherSession);
          setShowConflict(!isSwitch);
        }
      }
    }
    load();
  }, [roomCode, action, isSwitch]);

  // Grade + Timetable validation (runs once classroom + profile are ready)
  useEffect(() => {
    if (!profile || !classroom) return;

    // 1. Approved Grade Check
    const approved = profile.approved_classes || [];
    if (approved.length > 0 && !approved.includes(classroom.room_code)) {
      // Build friendly grade labels from approved room codes
      db.classrooms.toArray().then(allRooms => {
        const names = approved
          .map(rc => allRooms.find(r => r.room_code === rc)?.display_name || rc)
          .sort();
        setApprovedGradeNames(names);
      });
    }

    // 2. Timetable Match Check
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon...
    if (dayOfWeek < 1 || dayOfWeek > 5) {
      return;
    }

    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    db.periods.orderBy('period_number').toArray().then(allPeriods => {
      const teachingPeriods = allPeriods.filter(p => !p.is_break);
      const activePeriod = teachingPeriods.find(p => isTimeWithinRange(currentTime, p.start_time, p.end_time));
      if (!activePeriod) {
        setTimetableMatch('unmatched'); // Between periods / outside school hours.
        setScheduledSlot(null);
        return;
      }

      db.timetableSlots.toArray().then(allSlots => {
        const mySlots = allSlots.filter(s => s.teacher_id === profile.id);
        const matchingSlot = mySlots.find(
          s => s.day_of_week === dayOfWeek && s.period_number === activePeriod.period_number
        );

        if (!matchingSlot) {
          // Free period — no class scheduled
          setTimetableMatch('free');
          setScheduledSlot(null);
          if (isApprovedGrade) setMismatchReason(isSwitch ? 'room_change' : 'extra_class');
        } else if (
          matchingSlot.room_code === roomCode &&
          (matchingSlot.grade == null || matchingSlot.grade === classroom.grade)
        ) {
          // Exact match!
          setTimetableMatch('exact');
          setScheduledSlot(matchingSlot);
          setSelectedSubject(matchingSlot.subject); // pre-select subject
          setMismatchReason(isSwitch ? 'room_change' : ''); // no reason needed
        } else {
          // Different classroom
          setTimetableMatch('mismatch');
          setScheduledSlot(matchingSlot);
          if (isApprovedGrade) setMismatchReason(isSwitch ? 'room_change' : 'swap');
        }
      });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, classroom, isSwitch]);

  const currentPeriod = getCurrentPeriod(periods.filter(p => !p.is_break));

  // Active session data for checkout
  const [activeSession, setActiveSession] = useState<{
    check_in_at: string;
    subject: string;
    period_type: string;
    is_double: boolean;
  } | null>(null);

  useEffect(() => {
    if (action === 'checkout' && sessionId) {
      db.activeSessions.get(sessionId).then((s) => {
        if (s) {
          setActiveSession({
            check_in_at: s.check_in_at,
            subject: s.subject,
            period_type: s.period_type,
            is_double: s.is_double,
          });
        }
      });
    }
  }, [action, sessionId]);

  const queueSessionCheckout = async (session: ActiveSession, checkOutAt: string) => {
    if (!profile) throw new Error('Teacher profile is not available');
    const durationMins = Math.max(
      0,
      Math.floor((new Date(checkOutAt).getTime() - new Date(session.check_in_at).getTime()) / 60000)
    );
    const existing = await db.syncQueue.get(session.id);
    if (existing) {
      await db.syncQueue.update(session.id, {
        type: 'checkout',
        check_out_at: checkOutAt,
        duration_mins: durationMins,
        status: 'completed',
        synced: 0,
      });
    } else {
      await db.syncQueue.put({
        id: session.id,
        type: 'checkout',
        teacher_id: profile.id,
        room_code: session.room_code,
        subject: session.subject,
        period_type: session.period_type,
        check_in_at: session.check_in_at,
        check_out_at: checkOutAt,
        duration_mins: durationMins,
        status: 'completed',
        synced: 0,
        created_at: checkOutAt,
      });
    }
  };

  const handleCheckIn = async () => {
    if (!selectedSubject || !profile) return;
    if (needsReason && !effectiveMismatchReason) return;

    const now = Date.now();
    if (now - lastTapRef.current < 60000) return;
    lastTapRef.current = now;

    setLoading(true);
    setSaveError('');

    try {
      const id = generateUUID();
      const checkOutAt = new Date().toISOString();
      const checkInAt = new Date(Date.parse(checkOutAt) + 1).toISOString();
      const allSlots = await db.timetableSlots.toArray();
      const timetableDuration = scheduledSlot ? timetableDurationMins(scheduledSlot, allSlots) : undefined;
      const currentPeriodSchedule = currentPeriod
        ? periods.find(period => !period.is_break && period.period_number === currentPeriod.period_number)
        : undefined;
      const periodStart = currentPeriodSchedule ? timeToMinutes(currentPeriodSchedule.start_time) : Number.NaN;
      const periodEnd = currentPeriodSchedule ? timeToMinutes(currentPeriodSchedule.end_time) : Number.NaN;
      const singlePeriodDuration = Number.isFinite(periodStart) && Number.isFinite(periodEnd) && periodEnd > periodStart
        ? periodEnd - periodStart
        : undefined;
      const durationMins = timetableDuration ?? singlePeriodDuration ?? DEFAULT_SINGLE_PERIOD_DURATION_MINS;
      const isDouble = durationMins > DEFAULT_SINGLE_PERIOD_DURATION_MINS;
      const periodType = effectiveMismatchReason === 'relief' || !isApprovedGrade
        ? 'relief'
        : isDouble ? 'double_period' : 'regular';

      let storedReason: string | undefined;
      if (needsReason && effectiveMismatchReason) {
        const parts: string[] = [];
        if (!isApprovedGrade) parts.push('unapproved_grade');
        if (timetableMatch === 'mismatch') parts.push('timetable_mismatch');
        if (timetableMatch === 'free') parts.push('free_period');
        parts.push(effectiveMismatchReason);
        storedReason = parts.join(':');
      }

      const nextQueueItem = {
        id,
        type: 'checkin',
        teacher_id: profile.id,
        room_code: roomCode,
        subject: selectedSubject,
        period_type: periodType,
        check_in_at: checkInAt,
        duration_mins: durationMins,
        mismatch_reason: storedReason,
        status: 'active',
        synced: 0,
        created_at: checkInAt,
      } as const;

      const nextSession: ActiveSession = {
        id,
        teacher_id: profile.id,
        room_code: roomCode,
        display_name: classroom?.display_name || roomCode,
        subject: selectedSubject,
        period_type: periodType,
        check_in_at: checkInAt,
        is_double: isDouble,
        duration_mins: durationMins,
      };

      await db.transaction('rw', db.activeSessions, db.syncQueue, async () => {
        const existingSessions = await db.activeSessions.toArray();
        const alreadyInTargetRoom = existingSessions.some(session =>
          session.room_code === roomCode && (!session.teacher_id || session.teacher_id === profile.id)
        );
        if (alreadyInTargetRoom) {
          throw new Error('A session is already active in the scanned room.');
        }

        const sessionsToClose = existingSessions.filter(session =>
          session.room_code !== roomCode && (!session.teacher_id || session.teacher_id === profile.id)
        );
        for (const previousSession of sessionsToClose) {
          await queueSessionCheckout(previousSession, checkOutAt);
          await db.activeSessions.delete(previousSession.id);
        }

        await db.syncQueue.put(nextQueueItem);
        await db.activeSessions.put(nextSession);
      });
    } catch (error) {
      console.error('Unable to save check-in or class switch:', error);
      lastTapRef.current = 0;
      setLoading(false);
      setSaveError(
        error instanceof Error && error.message === 'A session is already active in the scanned room.'
          ? 'You are already checked into this room. Use Check Out instead of starting another session.'
          : 'Unable to save the class change. Your current session is unchanged; please try again.'
      );
      return;
    }

    setConflictSession(null);
    setShowConflict(false);

    window.dispatchEvent(new Event('attendance-changed'));
    setSubmitted(true);
    setTimeout(() => router.push('/teacher'), 1500);
  };

  const handleCheckOut = async () => {
    if (!sessionId || !profile) return;
    setLoading(true);

    const checkOutAt = new Date().toISOString();
    const session = await db.activeSessions.get(sessionId);
    if (!session) return;

    const durationMins = Math.floor(
      (new Date(checkOutAt).getTime() - new Date(session.check_in_at).getTime()) / 60000
    );

    const existing = await db.syncQueue.get(sessionId);
    if (existing) {
      await db.syncQueue.update(sessionId, {
        type: 'checkout',
        check_out_at: checkOutAt,
        duration_mins: durationMins,
        lesson_note: lessonNote || undefined,
        status: 'completed',
        synced: 0,
      });
    } else {
      await db.syncQueue.put({
        id: sessionId,
        type: 'checkout',
        teacher_id: profile.id,
        room_code: roomCode,
        subject: session.subject,
        period_type: session.period_type,
        check_in_at: session.check_in_at,
        check_out_at: checkOutAt,
        duration_mins: durationMins,
        lesson_note: lessonNote || undefined,
        status: 'completed',
        synced: 0,
        created_at: new Date().toISOString(),
      });
    }

    await db.activeSessions.delete(sessionId);
    window.dispatchEvent(new Event('attendance-changed'));
    setSubmitted(true);
    setTimeout(() => router.push('/teacher'), 1500);
  };

  if (submitted) {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-slate-50 flex items-center justify-center px-6">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
            <Check size={40} className="text-white" />
          </div>
          <h2 className="text-xl font-bold text-green-800">
            {action === 'checkout' ? 'Checked Out!' : 'Checked In!'}
          </h2>
        </div>
      </div>
    );
  }

  // CHECKOUT VIEW
  if (action === 'checkout' && activeSession) {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-slate-50">
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <button onClick={() => router.back()} className="p-1"><ArrowLeft size={20} /></button>
          <h1 className="font-semibold">Check Out</h1>
          <SyncStatusPill />
        </header>
        <main className="p-4 max-w-lg mx-auto space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <h2 className="text-xl font-bold text-slate-900">{classroom?.display_name || roomCode}</h2>
            <div className="mt-3 flex items-center gap-2">
              <span className="text-sm bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{activeSession.subject}</span>
              {activeSession.period_type === 'relief' && (
                <span className="text-sm bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">Relief</span>
              )}
            </div>
            <div className="mt-6 text-center">
              <div className="text-4xl font-bold text-blue-600">{elapsedMinutes(activeSession.check_in_at)} min</div>
              <p className="text-sm text-slate-500 mt-1">Since {formatTime(activeSession.check_in_at)}</p>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-900 mb-1">Lesson Topic / Syllabus Note (optional)</label>
            <textarea value={lessonNote} onChange={(e) => setLessonNote(e.target.value)} rows={2}
              className="w-full bg-white px-4 py-3 border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
              placeholder="e.g., Completed Chapter 5 - Photosynthesis" />
          </div>
          <button onClick={handleCheckOut} disabled={loading}
            className="w-full py-4 bg-red-600 text-white rounded-xl text-lg font-bold active:bg-red-700 disabled:opacity-50 transition-colors">
            {loading ? 'Checking Out...' : 'Check Out'}
          </button>
        </main>
      </div>
    );
  }

  // PRINCIPAL OBSERVATION VIEW
  if (profile && ['admin', 'principal'].includes(profile.role)) {
    return <PrincipalVisitView roomCode={roomCode} classroom={classroom} profile={profile} />;
  }

  // CHECKIN VIEW (teachers only)
  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <button onClick={() => router.back()} className="p-1"><ArrowLeft size={20} /></button>
        <h1 className="font-semibold">Check In</h1>
        <SyncStatusPill />
      </header>

      <main className="p-4 max-w-lg mx-auto space-y-4">
        {/* Active Session Conflict Warning */}
        {showConflict && conflictSession && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4">
            <div className="flex items-start gap-3">
              <AlertCircle size={20} className="text-amber-600 mt-0.5 shrink-0" />
              <div className="flex-1">
                <p className="font-semibold text-amber-800 text-sm">Active session in another room</p>
                <p className="text-xs text-amber-700 mt-1">
                  You are currently checked in at <strong>{conflictSession.display_name}</strong> ({conflictSession.subject}) since {formatTime(conflictSession.check_in_at)} ({elapsedMinutes(conflictSession.check_in_at)} min ago).
                </p>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => setShowConflict(false)}
                    className="flex-1 py-2 bg-amber-600 text-white rounded-lg text-xs font-semibold active:bg-amber-700">
                    Close previous & check in here
                  </button>
                  <button onClick={() => router.back()}
                    className="flex-1 py-2 border border-amber-300 text-amber-700 rounded-lg text-xs font-semibold active:bg-amber-100">
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Classroom Info */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-xl font-bold text-slate-900">{classroom?.display_name || roomCode}</h2>
          {currentPeriod && (
            <div className="mt-2 flex items-center gap-2 text-slate-600">
              <Clock size={15} />
              <span className="text-sm">{currentPeriod.label}</span>
            </div>
          )}
        </div>

        {/* Timetable Match Banner */}
        {timetableMatch === 'exact' && scheduledSlot && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-3 flex items-start gap-2.5">
            <CheckCircle2 size={18} className="text-green-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-green-800">Matches Timetable</p>
              <p className="text-xs text-green-700 mt-0.5">
                Period {scheduledSlot.period_number} &middot; {scheduledSlot.subject} &middot; {scheduledSlot.classroom_display_name || scheduledSlot.room_code}
              </p>
            </div>
          </div>
        )}

        {timetableMatch === 'mismatch' && scheduledSlot && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-amber-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-800">Timetable Mismatch</p>
              <p className="text-xs text-amber-700 mt-0.5">
                You are scheduled for <strong>{scheduledSlot.classroom_display_name || scheduledSlot.room_code}</strong> ({scheduledSlot.subject}) right now, but scanned <strong>{classroom?.display_name || roomCode}</strong>.
              </p>
            </div>
          </div>
        )}

        {timetableMatch === 'free' && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-amber-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-800">No Class Scheduled</p>
              <p className="text-xs text-amber-700 mt-0.5">
                You have no class scheduled in your timetable for {currentPeriod?.label || 'this period'}.
              </p>
            </div>
          </div>
        )}

        {hasNoTimetableMatch && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-amber-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-800">No Timetable Match</p>
              <p className="text-xs text-amber-700 mt-0.5">
                No scheduled period matches this class and time. You can still check in manually and choose a subject.
              </p>
            </div>
          </div>
        )}

        {/* Unapproved Grade Warning */}
        {!isApprovedGrade && (
          <div className="bg-red-50 border border-red-300 rounded-xl p-3 flex items-start gap-2.5">
            <AlertCircle size={18} className="text-red-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-800">Grade Not Assigned to You</p>
              <p className="text-xs text-red-700 mt-0.5">
                You are not approved for <strong>{classroom?.display_name || roomCode}</strong>.
                {approvedGradeNames.length > 0
                  ? <> Your assigned grades: <strong>{approvedGradeNames.join(', ')}</strong>.</>
                  : <> No grades assigned to your profile.</>}
              </p>
            </div>
          </div>
        )}

        {/* Reason Chips (required when mismatch or unapproved grade) */}
        {needsReason && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Reason for this session <span className="text-red-500">*</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {MISMATCH_REASONS.map(r => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setMismatchReason(r.key)}
                  className={`px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                    effectiveMismatchReason === r.key
                      ? 'bg-amber-600 text-white'
                      : 'bg-white border border-slate-300 text-slate-700 active:bg-slate-50'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {effectiveMismatchReason && (
              <p className="text-xs text-slate-500 mt-1.5">
                {MISMATCH_REASONS.find(r => r.key === effectiveMismatchReason)?.desc}
              </p>
            )}
          </div>
        )}

        {/* Subject Selection — locked when timetable match is exact and no override reason */}
        <div>
          <label className="block text-sm font-medium text-slate-900 mb-2">
            {timetableMatch === 'exact' && !needsReason ? 'Subject' : 'Select Subject'}
          </label>
          {timetableMatch === 'exact' && !needsReason && scheduledSlot ? (
            <div className="flex items-center gap-2">
              <span className="px-4 py-2 rounded-full text-sm font-medium bg-blue-600 text-white">
                {scheduledSlot.subject}
              </span>
              <span className="text-xs text-green-700 font-medium">Matched from Timetable</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(profile?.subjects || []).map((subject) => (
                <button
                  key={subject}
                  onClick={() => setSelectedSubject(subject)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                    selectedSubject === subject
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-300 text-slate-700 active:bg-slate-100'
                  }`}
                >
                  {subject}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Check In Button */}
        {saveError && (
          <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {saveError}
          </p>
        )}
        <button
          onClick={handleCheckIn}
          disabled={!selectedSubject || loading || showConflict || (needsReason && !effectiveMismatchReason)}
          className="w-full py-4 bg-green-600 text-white rounded-xl text-lg font-bold active:bg-green-700 disabled:opacity-50 transition-colors"
        >
          {loading ? (isSwitch ? 'Switching Class...' : 'Checking In...') : (isSwitch ? 'Check Out & Switch' : 'Check In')}
        </button>
      </main>
    </div>
  );
}

// ═══════════════════════════════════════════════════
// PRINCIPAL OBSERVATION VISIT COMPONENT
// ═══════════════════════════════════════════════════

import type { CachedProfile } from '@/lib/db';

const VISIT_PURPOSES = [
  'Classroom Observation',
  'Teaching Inspection',
  'Student Welfare Check',
  'Staff Meeting',
  'General Visit',
  'Other',
];

function PrincipalVisitView({ roomCode, classroom, profile }: {
  roomCode: string;
  classroom: CachedClassroom | null;
  profile: CachedProfile;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<'start' | 'active' | 'done'>('start');
  const [purpose, setPurpose] = useState('Classroom Observation');
  const [notes, setNotes] = useState('');
  const [remarks, setRemarks] = useState('');
  const [visitId, setVisitId] = useState('');
  const [startedAt, setStartedAt] = useState('');
  const [loading, setLoading] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (phase !== 'active') return;
    const t = setInterval(() => setTick(n => n + 1), 5000);
    return () => clearInterval(t);
  }, [phase]);

  const handleStartVisit = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await fetch('/api/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room_code: roomCode, purpose, notes: notes || null }),
      });
      if (res.ok) {
        const data = await res.json();
        setVisitId(data.id);
        setStartedAt(data.started_at);
        setPhase('active');
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to start visit');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEndVisit = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await fetch('/api/visits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: visitId, remarks: remarks || null }),
      });
      if (res.ok) {
        setPhase('done');
        setTimeout(() => router.push('/admin/status'), 2000);
      }
    } finally {
      setLoading(false);
    }
  };

  if (phase === 'done') {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-green-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
            <Check size={40} className="text-white" />
          </div>
          <h2 className="text-xl font-bold text-green-800">Visit Recorded</h2>
        </div>
      </div>
    );
  }

  if (phase === 'active') {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-slate-50">
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <h1 className="font-bold text-sm text-slate-900">Visit in Progress</h1>
          </div>
          <span className="text-xs text-slate-500">{classroom?.display_name || roomCode}</span>
        </header>
        <main className="p-4 max-w-lg mx-auto space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 text-center">
            <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold mb-1">{purpose}</p>
            <h2 className="text-xl font-bold text-slate-900">{classroom?.display_name || roomCode}</h2>
            <div className="mt-4">
              <p className="text-4xl font-black text-emerald-600 tabular-nums">{elapsedMinutes(startedAt)}</p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">minutes &middot; since {formatTime(startedAt)}</p>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-900 mb-1">Observation Remarks (optional)</label>
            <textarea value={remarks} onChange={e => setRemarks(e.target.value)} rows={3}
              className="w-full bg-white px-4 py-3 border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
              placeholder="e.g., Teacher was well-prepared, students engaged..." />
          </div>
          <button onClick={handleEndVisit} disabled={loading}
            className="w-full py-4 bg-red-600 text-white rounded-xl text-lg font-bold active:bg-red-700 disabled:opacity-50 transition-colors">
            {loading ? 'Ending Visit...' : 'End Visit'}
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <button onClick={() => router.back()} className="p-1"><ArrowLeft size={20} /></button>
        <h1 className="font-bold text-sm text-slate-900">Classroom Visit</h1>
        <div className="w-8" />
      </header>
      <main className="p-4 max-w-lg mx-auto space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold mb-1">Visiting</p>
          <h2 className="text-xl font-bold text-slate-900">{classroom?.display_name || roomCode}</h2>
          <p className="text-xs text-slate-500 mt-1">{profile.title} {profile.full_name}</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-900 mb-2">Purpose of Visit</label>
          <div className="flex flex-wrap gap-2">
            {VISIT_PURPOSES.map(p => (
              <button key={p} onClick={() => setPurpose(p)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  purpose === p ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-500 active:bg-slate-50'
                }`}>{p}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-900 mb-1">Notes (optional)</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
            className="w-full bg-white px-4 py-3 border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
            placeholder="e.g., Observing Grade 7 Tamil period..." />
        </div>
        <button onClick={handleStartVisit} disabled={loading}
          className="w-full py-4 bg-emerald-600 text-white rounded-xl text-lg font-bold active:bg-emerald-700 disabled:opacity-50 transition-colors">
          {loading ? 'Starting...' : 'Start Visit'}
        </button>
      </main>
    </div>
  );
}
