'use client';

import { EARLY_ACCESS_URL } from '@/lib/config/site';
import { authRedirect, isInvitation, withAuthRedirect } from '@/lib/utils/auth-redirect';
import { useState, useEffect } from 'react';
import { useSignIn, useUser } from '@clerk/nextjs';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { InsetInput } from '@/components/ui/inset-input';
import { TasteoLogo } from '@/components/ui/tasteo-logo';
import { TasteoBranding } from '@/components/ui/tasteo-branding';
import { useTranslations } from 'next-intl';
import { clearUserLocalStorage } from '@/lib/utils/clear-user-data';
import { LanguageSwitcher } from '@/components/ui/language-switcher';

export default function SignInPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signIn, setActive } = useSignIn();
  const { isSignedIn, isLoaded: userLoaded } = useUser();

  const redirect = authRedirect(searchParams?.get('redirect_url'));
  const redirectUrl = redirect ?? '/post-auth';
  const signUpHref =
    EARLY_ACCESS_URL && !isInvitation(redirect) ? EARLY_ACCESS_URL : withAuthRedirect('/sign-up', redirect);
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Get translations for current locale
  const t = useTranslations('auth.signIn');
  const tFooter = useTranslations('auth.footer');
  const tErrors = useTranslations('auth.errors');

  // Redirect if user is already signed in
  useEffect(() => {
    if (userLoaded && isSignedIn) {
      router.push(redirectUrl);
    }
  }, [userLoaded, isSignedIn, router, redirectUrl]);

  // Clear any persisted app state when component mounts to prevent cross-user data leakage
  useEffect(() => {
    clearUserLocalStorage();
  }, []);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      // Sign in existing user
      const result = await signIn?.create({
        identifier: email,
        password: password,
      });

      if (result?.status === 'complete' && setActive) {
        await setActive({ session: result.createdSessionId });
        router.push(redirectUrl);
      } else {
        setError(tErrors('invalidCredentials'));
        setIsLoading(false);
      }
    } catch (err: unknown) {
      console.error('Auth error:', err);
      // Use ambiguous error message for all authentication failures for security
      setError(tErrors('invalidCredentials'));
      setIsLoading(false);
    }
  };

  // Show loading state while locale and user are being loaded
  if (!userLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="text-center">
          <div className="mb-4 flex justify-center">
            <TasteoLogo className="h-16 w-16 text-black" />
          </div>
        </div>
      </div>
    );
  }

  // Don't render the form if already signed in (redirect is in progress)
  if (isSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="text-center">
          <div className="mb-4 flex justify-center">
            <TasteoLogo className="h-16 w-16 text-black" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Clerk CAPTCHA container - required for bot protection */}
      <div id="clerk-captcha"></div>

      {/* Header with Language Switcher */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-xl mx-auto px-8 py-6">
          <div className="flex items-center justify-between">
            <TasteoBranding />
            <LanguageSwitcher variant="dark" reloadOnChange={false} />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center bg-white px-8 py-12">
        <div className="w-full max-w-xl">
          {/* Heading */}
          <div className="mb-8 text-left">
            <h1 className="text-3xl font-black text-gray-900 mb-4">
              {t('title')}
            </h1>
            <p className="text-gray-600 text-base">
              {t('newToTasteo')}{' '}
              <Link href={signUpHref} className="text-orange-500 hover:underline font-medium">
                {t('signUpAction')}
              </Link>
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-6">
            <InsetInput
              label={t('emailLabel')}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('emailPlaceholder')}
              required
            />

            <InsetInput
              label={t('passwordLabel')}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('passwordPlaceholder')}
              required
            />

            {error && (
              <div className="text-sm text-red-600 bg-red-50 p-3 rounded">
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full h-12 bg-orange-500 hover:bg-orange-600 text-white text-base font-medium rounded-md"
            >
              {isLoading ? t('pleaseWait') : t('continueButton')}
            </Button>
          </form>

          {/* Footer */}
          <div className="mt-16 text-center text-xs text-gray-500">
            {tFooter.rich('captchaNotice', {
              privacyLink: (chunks) => (
                <a
                  href="https://www.cloudflare.com/privacypolicy/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-orange-500 hover:underline"
                >
                  {chunks}
                </a>
              ),
              termsLink: (chunks) => (
                <a
                  href="https://www.cloudflare.com/website-terms/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-orange-500 hover:underline"
                >
                  {chunks}
                </a>
              ),
            })}
          </div>

          {/* Bottom branding */}
          <div className="mt-8 flex items-center justify-center text-sm text-gray-500">
            <TasteoBranding className="scale-50 opacity-60 -mr-8" />
            <span className="mx-3">•</span>
            <span>{tFooter('poweredBy')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
