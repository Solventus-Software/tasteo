'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { useUserPreferences, useUpdateUserPreferences } from '@/lib/hooks/use-user';

type Theme = 'light' | 'dark';

interface WebappThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  isLoading: boolean;
}

const WebappThemeContext = createContext<WebappThemeContextType | undefined>(undefined);

export function WebappThemeProvider({
  children,
  forceLight = false
}: {
  children: React.ReactNode;
  forceLight?: boolean;
}) {
  const [theme, setThemeState] = useState<Theme>('light');
  const [mounted, setMounted] = useState(false);
  const { user } = useUser();

  // Use Convex hooks for user preferences
  // Convex queries automatically update when data changes
  const { userPreferences, isLoading } = useUserPreferences();

  const updatePreferences = useUpdateUserPreferences();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Set theme immediately if forceLight is true (before mount)
  useEffect(() => {
    if (forceLight && typeof document !== 'undefined') {
      setThemeState('light');
      document.documentElement.classList.remove('dark');
      return;
    }
  }, [forceLight]);

  // Set theme when user preferences are loaded
  useEffect(() => {
    if (forceLight) {
      // Force light mode for auth/onboarding pages
      setThemeState('light');
      document.documentElement.classList.remove('dark');
    } else if (userPreferences?.theme_preference) {
      const newTheme = userPreferences.theme_preference as Theme;
      setThemeState(newTheme);
      document.documentElement.classList.toggle('dark', newTheme === 'dark');
    } else if (mounted) {
      // Fallback to system preference for authenticated users without preference
      const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      setThemeState(systemTheme);
      document.documentElement.classList.toggle('dark', systemTheme === 'dark');
    }
  }, [userPreferences, mounted, forceLight]);

  const setTheme = async (newTheme: Theme) => {
    setThemeState(newTheme);
    document.documentElement.classList.toggle('dark', newTheme === 'dark');

    // Save to database if user is authenticated
    if (user) {
      try {
        await updatePreferences.mutateAsync({
          theme_preference: newTheme,
        });
      } catch (error) {
        console.error('Failed to save theme preference:', error);
      }
    }
  };

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
  };

  // Prevent hydration mismatch
  if (!mounted) {
    // If forceLight is true, ensure light mode is set immediately
    if (forceLight && typeof document !== 'undefined') {
      document.documentElement.classList.remove('dark');
    }
    return <div className={`min-h-screen ${forceLight ? 'bg-white' : 'bg-gray-50 dark:bg-gray-900'}`} />;
  }

  return (
    <WebappThemeContext.Provider value={{ theme, toggleTheme, setTheme, isLoading }}>
      {children}
    </WebappThemeContext.Provider>
  );
}

export function useWebappTheme() {
  const context = useContext(WebappThemeContext);
  if (context === undefined) {
    throw new Error('useWebappTheme must be used within a WebappThemeProvider');
  }
  return context;
}