'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSignUp, useUser } from '@clerk/nextjs';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { InsetInput } from '@/components/ui/inset-input';
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from '@/components/ui/input-otp';
import { LanguageSwitcher } from '@/components/ui/language-switcher';
import { TasteoBranding } from '@/components/ui/tasteo-branding';
import { TasteoLogo } from '@/components/ui/tasteo-logo';
import { EARLY_ACCESS_URL, MARKETING_URL, PRIVACY_URL, TERMS_URL } from '@/lib/config/site';
import { authRedirect, isInvitation, withAuthRedirect } from '@/lib/utils/auth-redirect';
import { clearUserLocalStorage } from '@/lib/utils/clear-user-data';

const LEGAL_POLICY_VERSION = process.env.NEXT_PUBLIC_LEGAL_POLICY_VERSION ?? '2026-02-16';
const LEGAL_TEXT_CHECKSUM = process.env.NEXT_PUBLIC_LEGAL_TEXT_CHECKSUM ?? 'terms-privacy-v1';

type ClerkError = { errors?: Array<{ code?: string; message?: string; longMessage?: string }> };

function clerkErrorCode(error: unknown): string | undefined {
  return (error as ClerkError | null)?.errors?.[0]?.code;
}

/** Same look as sign-in: Tasteo header, inset fields, then a 6-digit email code. */
export default function SignUpPage() {
  const router = useRouter();
  const redirect = authRedirect(useSearchParams()?.get('redirect_url'));
  const closedUrl = isInvitation(redirect) ? undefined : EARLY_ACCESS_URL;
  const { signUp, setActive, isLoaded } = useSignUp();
  const { isSignedIn, isLoaded: userLoaded } = useUser();
  const locale = useLocale();
  const t = useTranslations('auth.signUp');
  const tFooter = useTranslations('auth.footer');
  const tErrors = useTranslations('auth.errors');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [code, setCode] = useState('');
  const [pendingVerification, setPendingVerification] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const destination = redirect ?? '/post-auth';

  useEffect(() => {
    if (closedUrl) window.location.href = closedUrl;
  }, [closedUrl]);

  useEffect(() => {
    if (userLoaded && isSignedIn) router.push(destination);
  }, [userLoaded, isSignedIn, router, destination]);

  useEffect(() => {
    clearUserLocalStorage();
  }, []);

  const createAccount = async () => {
    if (!agreedToTerms) {
      setError(tErrors('agreeToTerms'));
      return;
    }
    try {
      await signUp?.create({
        emailAddress: email.trim(),
        password,
        unsafeMetadata: {
          legalAcceptance: {
            accepted: true,
            policyVersion: LEGAL_POLICY_VERSION,
            locale,
            sourceFlow: 'sign_up',
            legalTextChecksum: LEGAL_TEXT_CHECKSUM,
            acceptedAt: Date.now(),
          },
        },
      });
      await signUp?.prepareEmailAddressVerification({ strategy: 'email_code' });
      setPendingVerification(true);
    } catch (createError) {
      const errorCode = clerkErrorCode(createError);
      if (errorCode === 'form_identifier_exists') setError(tErrors('emailTaken'));
      else if (errorCode === 'form_password_pwned') setError(tErrors('passwordBreached'));
      else if (errorCode === 'form_param_format_invalid') setError(tErrors('invalidEmail'));
      else if (errorCode === 'form_password_length_too_short') setError(tErrors('passwordTooShort'));
      else setError((createError as ClerkError)?.errors?.[0]?.longMessage ?? tErrors('authenticationFailed'));
    }
  };

  const verifyCode = async () => {
    try {
      const result = await signUp?.attemptEmailAddressVerification({ code });
      if (result?.status === 'complete' && result.createdSessionId && setActive) {
        await setActive({ session: result.createdSessionId });
        router.push(destination);
        return;
      }
      setError(tErrors('verificationFailed'));
    } catch (verifyError) {
      const errorCode = clerkErrorCode(verifyError);
      if (errorCode === 'form_code_incorrect') setError(tErrors('verificationCodeIncorrect'));
      else if (errorCode === 'verification_expired') setError(tErrors('verificationExpired'));
      else setError(tErrors('verificationFailed'));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setIsLoading(true);
    try {
      await (pendingVerification ? verifyCode() : createAccount());
    } finally {
      setIsLoading(false);
    }
  };

  const resendCode = async () => {
    setError('');
    try {
      await signUp?.prepareEmailAddressVerification({ strategy: 'email_code' });
      setNotice(t('codeResent'));
    } catch {
      setError(tErrors('genericError'));
    }
  };

  if (closedUrl || !userLoaded || isSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <TasteoLogo className="h-16 w-16 text-black" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Clerk bot protection renders here */}
      <div id="clerk-captcha"></div>

      <div className="border-b border-gray-100 bg-white">
        <div className="mx-auto max-w-xl px-8 py-6">
          <div className="flex items-center justify-between">
            <TasteoBranding />
            <LanguageSwitcher variant="dark" reloadOnChange={false} />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center bg-white px-8 py-12">
        <div className="w-full max-w-xl">
          <div className="mb-8 text-left">
            <h1 className="mb-4 text-3xl font-black text-gray-900">
              {pendingVerification ? t('titleVerification') : t('title')}
            </h1>
            <p className="text-base text-gray-600">
              {pendingVerification ? (
                t('descriptionVerification', { email: email.trim() })
              ) : (
                <>
                  {t('description')}{' '}
                  {t('haveAccount')}{' '}
                  <Link href={withAuthRedirect('/sign-in', redirect)} className="font-medium text-orange-500 hover:underline">
                    {t('signInLink')}
                  </Link>
                </>
              )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {pendingVerification ? (
              <div className="space-y-4">
                <label className="block text-center text-sm font-medium text-gray-700">{t('verificationCodeLabel')}</label>
                <div className="flex justify-center">
                  <InputOTP maxLength={6} value={code} onChange={setCode} autoFocus>
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                    </InputOTPGroup>
                    <InputOTPSeparator />
                    <InputOTPGroup>
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                      <InputOTPSlot index={5} />
                    </InputOTPGroup>
                  </InputOTP>
                </div>
              </div>
            ) : (
              <>
                <InsetInput
                  label={t('emailLabel')}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t('emailPlaceholder')}
                  required
                />
                <InsetInput
                  label={t('passwordLabel')}
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t('passwordPlaceholder')}
                  minLength={8}
                  required
                />
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="terms"
                    checked={agreedToTerms}
                    onChange={(event) => setAgreedToTerms(event.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-gray-300 accent-orange-500"
                  />
                  <label htmlFor="terms" className="text-sm text-gray-600">
                    {t('termsPrefix')}{' '}
                    <a href={TERMS_URL ?? MARKETING_URL} target="_blank" rel="noopener noreferrer" className="text-orange-500 hover:underline">
                      {t('terms')}
                    </a>{' '}
                    {t('termsAnd')}{' '}
                    <a href={PRIVACY_URL ?? MARKETING_URL} target="_blank" rel="noopener noreferrer" className="text-orange-500 hover:underline">
                      {t('privacyPolicy')}
                    </a>
                    .
                  </label>
                </div>
              </>
            )}

            {error && <div className="rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>}
            {notice && <div className="rounded bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

            <Button
              type="submit"
              disabled={isLoading || !isLoaded || (pendingVerification && code.length < 6)}
              className="h-12 w-full rounded-md bg-orange-500 text-base font-medium text-white hover:bg-orange-600"
            >
              {isLoading ? t('pleaseWait') : pendingVerification ? t('verifyButton') : t('continueButton')}
            </Button>

            {pendingVerification && (
              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setPendingVerification(false);
                    setCode('');
                    setError('');
                    setNotice('');
                  }}
                  className="text-gray-600 hover:text-gray-900"
                >
                  {t('goBack')}
                </button>
                <button type="button" onClick={resendCode} className="font-medium text-orange-500 hover:underline">
                  {t('resendCode')}
                </button>
              </div>
            )}
          </form>

          <div className="mt-16 text-center text-xs text-gray-500">
            {tFooter.rich('captchaNotice', {
              privacyLink: (chunks) => (
                <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer" className="text-orange-500 hover:underline">
                  {chunks}
                </a>
              ),
              termsLink: (chunks) => (
                <a href="https://www.cloudflare.com/website-terms/" target="_blank" rel="noopener noreferrer" className="text-orange-500 hover:underline">
                  {chunks}
                </a>
              ),
            })}
          </div>

          <div className="mt-8 flex items-center justify-center text-sm text-gray-500">
            <TasteoBranding className="-mr-8 scale-50 opacity-60" />
            <span className="mx-3">•</span>
            <span>{tFooter('poweredBy')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
