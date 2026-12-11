'use client';

import { useState, useEffect } from 'react';
import { db, type CachedProfile } from '../db';
import { createClient } from '../supabase-client';

export function useProfile() {
  const [profile, setProfile] = useState<CachedProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        // Try IndexedDB first (offline-first)
        const cached = await db.profiles.toArray();
        if (cached.length > 0) {
          setProfile(cached[0]);
          setLoading(false);
        }

        // If online, fetch fresh
        if (navigator.onLine) {
          const supabase = createClient();
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const { data } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', user.id)
              .single();
            if (data) {
              await db.profiles.put(data);
              setProfile(data);
            }
          }
        }
      } catch (e) {
        console.error('Error loading profile:', e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return { profile, loading };
}
