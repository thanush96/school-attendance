'use client';

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { liveQuery } from 'dexie';
import { Moon, Sun } from 'lucide-react';
import { db } from '@/lib/db';

type ThemeMode = 'dark' | 'light';

interface TeacherThemeContextValue {
  mode: ThemeMode;
  isActive: boolean;
  toggleTheme: () => void;
}

const TeacherThemeContext = createContext<TeacherThemeContextValue | null>(null);

function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    return window.localStorage.getItem('teacher-mobile-theme') === 'light' ? 'light' : 'dark';
  } catch (error) {
    console.error('Unable to read teacher theme preference:', error);
    return 'dark';
  }
}

export function TeacherThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mode, setMode] = useState<ThemeMode>(getStoredTheme);
  const [isTeacher, setIsTeacher] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const isTeacherRoute = pathname === '/scan' || pathname === '/teacher' || pathname.startsWith('/teacher/');
  const isActive = isTeacherRoute && isTeacher && isMobile;

  useEffect(() => {
    if (!isTeacherRoute) return;

    const subscription = liveQuery(() => db.profiles.toArray()).subscribe({
      next: profiles => setIsTeacher(profiles[0]?.role === 'teacher'),
      error: error => {
        console.error('Unable to read teacher role for theme:', error);
        setIsTeacher(false);
      },
    });

    return () => subscription.unsubscribe();
  }, [isTeacherRoute]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateIsMobile = () => setIsMobile(mediaQuery.matches);
    updateIsMobile();
    mediaQuery.addEventListener('change', updateIsMobile);
    return () => mediaQuery.removeEventListener('change', updateIsMobile);
  }, []);

  useLayoutEffect(() => {
    if (!isActive) return;

    const root = document.documentElement;
    const previousTheme = root.getAttribute('data-teacher-theme');
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const originalMetaContents = metas.map(meta => meta.content);
    const themeColor = mode === 'dark' ? '#0B1220' : '#F8FAFC';

    root.setAttribute('data-teacher-theme', mode);
    if (metas.length) {
      metas.forEach(meta => { meta.content = themeColor; });
    } else {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = themeColor;
      document.head.append(meta);
    }

    return () => {
      if (previousTheme === null) root.removeAttribute('data-teacher-theme');
      else root.setAttribute('data-teacher-theme', previousTheme);

      metas.forEach((meta, index) => { meta.content = originalMetaContents[index]; });
      if (!metas.length) {
        document.querySelector('meta[name="theme-color"]')?.remove();
      }
    };
  }, [isActive, mode]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'teacher-mobile-theme') {
        setMode(event.newValue === 'light' ? 'light' : 'dark');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleTheme = useCallback(() => {
    const nextMode = mode === 'dark' ? 'light' : 'dark';
    try {
      window.localStorage.setItem('teacher-mobile-theme', nextMode);
    } catch (error) {
      console.error('Unable to save teacher theme preference:', error);
    }
    setMode(nextMode);
  }, [mode]);

  const contextValue = useMemo(() => ({ mode, isActive, toggleTheme }), [mode, isActive, toggleTheme]);

  return <TeacherThemeContext.Provider value={contextValue}>{children}</TeacherThemeContext.Provider>;
}

export function TeacherThemeToggle() {
  const theme = useContext(TeacherThemeContext);
  if (!theme) throw new Error('TeacherThemeToggle must be used within TeacherThemeProvider');
  if (!theme.isActive) return null;

  const Icon = theme.mode === 'dark' ? Sun : Moon;
  const nextMode = theme.mode === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      onClick={theme.toggleTheme}
      aria-label={`Switch to ${nextMode} mode`}
      title={`Switch to ${nextMode} mode`}
      className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-slate-700/60"
    >
      <Icon size={19} aria-hidden="true" />
    </button>
  );
}
