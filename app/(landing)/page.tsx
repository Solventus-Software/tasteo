'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';

export default function Home() {
  const router = useRouter();
  const { isSignedIn, isLoaded } = useAuth();

  useEffect(() => {
    if (!isLoaded) return;

    // If user is already signed in, redirect to dashboard
    if (isSignedIn) {
      router.push('/dashboard');
    } else {
      // If user is not signed in, redirect to sign-in
      router.push('/sign-in');
    }
  }, [isSignedIn, isLoaded, router]);

  // Show loading state while checking auth
  return <TasteoLoadingScreen isLoading={true} />;
}
