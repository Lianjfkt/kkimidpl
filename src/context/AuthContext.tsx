'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, rawClient } from '@/lib/supabaseClient';
import { Profile } from '@/lib/mockData';

interface AuthContextType {
  user: any | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: any; role?: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function syncServerSessionCookie(accessToken: string | null) {
  try {
    if (accessToken) {
      await fetch('/api/auth/session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } else {
      await fetch('/api/auth/session', { method: 'DELETE' });
    }
  } catch {
    // Non-blocking fallback; client-side guard still enforces access
  }
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const router = useRouter();
  const [user, setUser] = useState<any | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const lastFetchedUserId = useRef<string | null>(null);

  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await rawClient
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (!error && data) {
        setProfile(data);
        lastFetchedUserId.current = userId;
        return data.role;
      } else if (error) {
        console.error('fetchProfile error:', error.message);
      }
    } catch (err) {
      console.error('Failed to fetch profile', err);
    }
    return null;
  };

  useEffect(() => {
    let mounted = true;

    const initializeAuth = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        if (data?.session?.user) {
          setUser(data.session.user);
          await syncServerSessionCookie(data.session.access_token);
          if (lastFetchedUserId.current !== data.session.user.id) {
            await fetchProfile(data.session.user.id);
          }
        } else {
          setUser(null);
          setProfile(null);
          await syncServerSessionCookie(null);
        }
      } catch (err) {
        console.error('Failed to initialize auth', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initializeAuth();

    const { data: authListener } = rawClient.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (session?.user) {
        setUser(session.user);
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          await syncServerSessionCookie(session.access_token);
        }
        if (lastFetchedUserId.current !== session.user.id) {
          await fetchProfile(session.user.id);
        }
      } else {
        setUser(null);
        setProfile(null);
        lastFetchedUserId.current = null;
        await syncServerSessionCookie(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setLoading(false);
      return { error, role: null };
    }

    let role: string | null = null;
    if (data?.session?.access_token) {
      await syncServerSessionCookie(data.session.access_token);
    }
    if (data?.user) {
      setUser(data.user);
      role = await fetchProfile(data.user.id);
    }
    setLoading(false);
    return { error: null, role };
  };

  const signOut = async () => {
    setLoading(true);
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    lastFetchedUserId.current = null;
    await syncServerSessionCookie(null);
    setLoading(false);
    router.push('/login');
    router.refresh();
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
