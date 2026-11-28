"use client";

import { fetchCurrentAccount } from '@/lib/utils/current-account';
import { msg } from '@/lib/i18n/msg';
import { MARKETING_URL, PRIVACY_URL, TERMS_URL } from '@/lib/config/site';
import { Component, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useUser, useClerk, useSignUp } from '@clerk/nextjs';
import {
  useCreateInvitationExchangeToken,
  useInvitationByExchangeToken,
  useAcceptInvitationWithExchangeToken,
} from '@/lib/hooks/use-staff';
import { Button } from '@/components/ui/button';
import { InsetInput } from '@/components/ui/inset-input';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { TasteoLogo } from '@/components/ui/tasteo-logo';
import { TasteoBranding } from '@/components/ui/tasteo-branding';
import { LanguageSwitcher } from '@/components/ui/language-switcher';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import Link from 'next/link';
import { clearAllUserData } from '@/lib/utils/clear-user-data';
import { useLocale, useTranslations } from 'next-intl';

const LEGAL_POLICY_VERSION =
  process.env.NEXT_PUBLIC_LEGAL_POLICY_VERSION ?? '2026-02-16';
const LEGAL_TEXT_CHECKSUM =
  process.env.NEXT_PUBLIC_LEGAL_TEXT_CHECKSUM ?? 'terms-privacy-v1';

// Error boundary to catch Convex query errors during render
class InvitationErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    const message = error.message?.includes('Server Error')
      ? msg('Esta invitación ya no está disponible. Puede que haya caducado, se haya cancelado o ya se haya aceptado.')
      : error.message || msg('No se pudo cargar esta invitación.');
    return { hasError: true, errorMessage: message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white flex flex-col items-center justify-center px-8">
          <AlertCircle className="w-16 h-16 text-red-500 mb-6" />
          <h1 className="text-3xl font-black text-red-600 mb-4">{msg("Error en la invitación")}</h1>
          <p className="text-gray-600 text-base mb-8 text-center max-w-md">{this.state.errorMessage}</p>
          <Link href="/">
            <Button className="h-12 px-8 bg-orange-500 hover:bg-orange-600 text-white text-base font-medium rounded-md">
              {msg("Ir al inicio")}
            </Button>
          </Link>
        </div>
      );
    }
    return this.props.children;
  }
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'administrador/a',
  restaurant_owner: 'propietario/a',
  manager: 'gerente',
  employee: 'empleado/a',
};
const roleLabel = (role: string | undefined) => msg(ROLE_LABELS[role ?? ''] ?? role ?? '');

export default function InviteAcceptPage() {
  return (
    <InvitationErrorBoundary>
      <InviteAcceptContent />
    </InvitationErrorBoundary>
  );
}

function InviteAcceptContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, isLoaded: isUserLoaded } = useUser();
  const clerk = useClerk();
  const { signUp: clerkSignUp, setActive } = useSignUp();
  const urlToken = searchParams?.get('token');
  const urlExchangeToken = searchParams?.get('invite');
  const locale = useLocale();

  const t = useTranslations('auth.invitation');
  const tSignUp = useTranslations('auth.signUp');
  const tErrors = useTranslations('auth.errors');

  const [acceptanceState, setAcceptanceState] = useState<'loading' | 'error' | 'success' | 'needs_signup' | 'email_mismatch'>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [exchangeToken, setExchangeToken] = useState<string | null>(null);
  const [tokenResolved, setTokenResolved] = useState(false);
  const rawExchangeInFlightRef = useRef(false);

  // Sign-up form state
  const [password, setPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [signUpLoading, setSignUpLoading] = useState(false);
  const [signUpError, setSignUpError] = useState('');

  const { createExchangeToken } = useCreateInvitationExchangeToken();

  // Resolve invitation token from URL/storage:
  // raw `token` -> short-lived exchange token -> sessionStorage -> URL scrub.
  // The exchange finishes even if React re-runs the effect meanwhile: the ref
  // keeps it to one request and its result must not be thrown away.
  useEffect(() => {
    const scrubUrl = () => {
      if (typeof window === 'undefined') return;
      const currentUrl = new URL(window.location.href);
      let changed = false;
      if (currentUrl.searchParams.has('token')) {
        currentUrl.searchParams.delete('token');
        changed = true;
      }
      if (currentUrl.searchParams.has('invite')) {
        currentUrl.searchParams.delete('invite');
        changed = true;
      }
      if (changed) {
        const cleanedPath = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
        window.history.replaceState({}, '', cleanedPath || currentUrl.pathname);
      }
    };

    const resolveToken = async () => {
      const normalizedExchangeFromUrl = urlExchangeToken?.trim();
      if (normalizedExchangeFromUrl) {
        setExchangeToken(normalizedExchangeFromUrl);
        try {
          sessionStorage.setItem(
            'pending_invitation_exchange_token',
            normalizedExchangeFromUrl
          );
        } catch {}
        scrubUrl();
        setTokenResolved(true);
        return;
      }

      try {
        const pendingExchangeToken = sessionStorage.getItem(
          'pending_invitation_exchange_token'
        );
        // A freshly opened link wins over what an earlier visit left behind.
        if (pendingExchangeToken && !urlToken?.trim()) {
          setExchangeToken(pendingExchangeToken);
          setTokenResolved(true);
          return;
        }

        const legacyRawToken = sessionStorage.getItem('pending_invitation_token');
        if (legacyRawToken) {
          try {
            const result = await createExchangeToken(legacyRawToken);
            setExchangeToken(result.exchangeToken);
            sessionStorage.setItem(
              'pending_invitation_exchange_token',
              result.exchangeToken
            );
            sessionStorage.removeItem('pending_invitation_token');
          } catch {
            // legacy token may already be invalid
          }
        }
      } catch {
        // sessionStorage may be unavailable in some contexts
      }

      const normalizedRawFromUrl = urlToken?.trim();
      if (normalizedRawFromUrl) {
        if (rawExchangeInFlightRef.current) {
          return;
        }

        rawExchangeInFlightRef.current = true;
        try {
          const result = await createExchangeToken(normalizedRawFromUrl);
          setExchangeToken(result.exchangeToken);
          try {
            sessionStorage.setItem(
              'pending_invitation_exchange_token',
              result.exchangeToken
            );
            sessionStorage.removeItem('pending_invitation_token');
          } catch {}
          scrubUrl();
        } catch {
          setAcceptanceState('error');
          setErrorMessage(t('invalidLink'));
        } finally {
          rawExchangeInFlightRef.current = false;
          setTokenResolved(true);
        }
        return;
      }

      setTokenResolved(true);
    };

    void resolveToken();
  }, [urlToken, urlExchangeToken, createExchangeToken, t]);

  // Fetch invitation details using Convex (via short-lived exchange token)
  const { invitation: liveInvitation, isLoading: invitationLoading } = useInvitationByExchangeToken(
    exchangeToken ?? undefined
  );
  // Accepting spends the link, so the query then answers "not found". That is
  // the success of this page, not an error: keep what it showed.
  const lastInvitationRef = useRef(liveInvitation);
  if (liveInvitation) lastInvitationRef.current = liveInvitation;
  const isSettled = isAccepting || acceptanceState === 'success';
  const invitation = isSettled ? liveInvitation ?? lastInvitationRef.current : liveInvitation;
  const autoAcceptedRef = useRef(false);
  // Derive error state from invitation data
  const invitationError = useMemo(() => {
    if (invitationLoading || !exchangeToken) return null;
    if (invitation === null) {
      return { message: t('notFound') };
    }
    if (invitation.status === 'expired') {
      return { message: t('expired') };
    }
    if (invitation.status === 'cancelled') {
      return { message: t('cancelled') };
    }
    // "accepted" is NOT an error — the webhook may have already processed it
    return null;
  }, [invitation, invitationLoading, exchangeToken, t]);

  // Mutation to accept invitation using short-lived exchange token
  const { acceptInvitationWithExchangeToken: acceptInvitationMutate } =
    useAcceptInvitationWithExchangeToken();

  const handleAcceptInvitation = useCallback(async () => {
    // Prevent multiple simultaneous acceptance attempts
    if (isAccepting) {
      return;
    }

    if (!user || !exchangeToken || !invitation) {
      return;
    }

    // Already accepted by webhook — handled in useEffect
    if (invitation.status === 'accepted') {
      return;
    }

    // Only proceed if invitation is pending
    if (invitation.status !== 'pending') {
      setAcceptanceState('error');
      setErrorMessage(t('alreadyProcessed'));
      return;
    }

    setIsAccepting(true);

    try {
      setAcceptanceState('loading');

      const userData = await fetchCurrentAccount();
      if (!userData) {
        throw new Error(t('userInfoFailed'));
      }

      // Accept the invitation using Convex mutation
      await acceptInvitationMutate(exchangeToken.trim(), userData._id);

      // Clear the saved token since invitation was accepted
      try {
        sessionStorage.removeItem('pending_invitation_exchange_token');
        sessionStorage.removeItem('pending_invitation_token');
      } catch {}

      setAcceptanceState('success');

      const restaurant = Array.isArray(invitation.restaurant)
        ? invitation.restaurant[0]
        : invitation.restaurant;

      if (restaurant?._id) {
        localStorage.setItem('auto_select_restaurant_id', restaurant._id);
      }

      setTimeout(() => {
        router.push('/dashboard');
      }, 2000);
    } catch (error) {
      console.error('Error accepting invitation:', error);

      // If invitation is already accepted or user is already staff, treat as success
      const msg = error instanceof Error ? error.message : '';
      if (msg.includes('already been accepted') ||
          msg.includes('already staff') ||
          msg.includes('alreadyMember')) {
        const restaurant = Array.isArray(invitation.restaurant)
          ? invitation.restaurant[0]
          : invitation.restaurant;

        if (restaurant?._id) {
          localStorage.setItem('auto_select_restaurant_id', restaurant._id);
        }

        try {
          sessionStorage.removeItem('pending_invitation_exchange_token');
          sessionStorage.removeItem('pending_invitation_token');
        } catch {}
        setAcceptanceState('success');
        setTimeout(() => {
          router.push('/dashboard');
        }, 2000);
        return;
      }

      setErrorMessage(error instanceof Error ? error.message : t('acceptFailed'));
      setAcceptanceState('error');
    } finally {
      setIsAccepting(false);
    }
  }, [user, exchangeToken, invitation, acceptInvitationMutate, router, isAccepting, t]);

  const handleSignOutForEmailMismatch = useCallback(async () => {
    try {
      // Clear all user-specific data
      clearAllUserData();

      // Sign out from Clerk - redirect to same page so user can sign in with correct account
      await clerk.signOut({
        redirectUrl: window.location.href,
      });
    } catch (error) {
      console.error('Error signing out:', error);
      // Even if signout fails, clear data and show signup form
      clearAllUserData();
      setAcceptanceState('needs_signup');
      setIsSigningOut(false);
    }
  }, [clerk]);

  // Custom sign-up form handler
  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignUpError('');
    setSignUpLoading(true);

    const invitationEmail = invitation && 'email' in invitation ? invitation.email ?? '' : '';

    try {
      if (!pendingVerification) {
        // Step 1: Create account
        if (!agreedToTerms) {
          setSignUpError(tErrors('agreeToTerms'));
          setSignUpLoading(false);
          return;
        }

        try {
          await clerkSignUp?.create({
            emailAddress: invitationEmail,
            password: password,
            unsafeMetadata: {
              legalAcceptance: {
                accepted: true,
                policyVersion: LEGAL_POLICY_VERSION,
                locale,
                sourceFlow: 'invitation_accept_sign_up',
                legalTextChecksum: LEGAL_TEXT_CHECKSUM,
                acceptedAt: Date.now(),
              },
            },
          });

          await clerkSignUp?.prepareEmailAddressVerification({ strategy: 'email_code' });

          setPendingVerification(true);
          setSignUpLoading(false);
        } catch (createError: unknown) {
          if (createError && typeof createError === 'object' && 'errors' in createError) {
            const clerkError = createError as { errors: Array<{ message: string; code?: string; longMessage?: string }> };
            const errorCode = clerkError.errors[0]?.code;

            if (errorCode === 'form_identifier_exists') {
              setSignUpError(t('emailExistsSignIn'));
            } else if (errorCode === 'form_password_pwned') {
              setSignUpError(tErrors('passwordBreached'));
            } else if (errorCode === 'form_param_format_invalid') {
              setSignUpError(tErrors('invalidEmail'));
            } else if (errorCode === 'form_password_length_too_short') {
              setSignUpError(tErrors('passwordTooShort'));
            } else {
              const errorMessage = clerkError.errors[0]?.message || tErrors('authenticationFailed');
              setSignUpError(errorMessage);
            }
          } else {
            setSignUpError(tErrors('genericError'));
          }
          setSignUpLoading(false);
          return;
        }
      } else {
        // Step 2: Verify email
        try {
          const completeSignUp = await clerkSignUp?.attemptEmailAddressVerification({
            code: verificationCode,
          });

          if (completeSignUp?.status === 'complete' || completeSignUp?.status === 'abandoned') {
            if (setActive && completeSignUp.createdSessionId) {
              await setActive({ session: completeSignUp.createdSessionId });
              await new Promise(resolve => setTimeout(resolve, 100));
              // Redirect back to invitation page — the existing acceptance logic will kick in
              router.push('/invite/accept');
            } else {
              setSignUpError(tErrors('sessionCreationFailed'));
              setSignUpLoading(false);
            }
          } else {
            setSignUpError(tErrors('verificationFailed'));
            setSignUpLoading(false);
          }
        } catch (verifyError: unknown) {
          if (verifyError && typeof verifyError === 'object' && 'errors' in verifyError) {
            const clerkError = verifyError as { errors: Array<{ message: string; code?: string }> };
            const errorCode = clerkError.errors[0]?.code;

            if (errorCode === 'form_code_incorrect') {
              setSignUpError(tErrors('verificationCodeIncorrect'));
            } else if (errorCode === 'verification_expired') {
              setSignUpError(tErrors('verificationExpired'));
            } else {
              const errorMessage = clerkError.errors[0]?.message || tErrors('verificationFailed');
              setSignUpError(errorMessage);
            }
          } else {
            setSignUpError(tErrors('verificationFailed'));
          }
          setSignUpLoading(false);
          return;
        }
      }
    } catch (err: unknown) {
      console.error('Unexpected auth error:', err);
      setSignUpError(tErrors('genericError'));
      setSignUpLoading(false);
    }
  };

  useEffect(() => {
    if (isSettled) return;

    if (!tokenResolved) {
      setAcceptanceState('loading');
      return;
    }

    if (!exchangeToken) {
      console.error('No invitation exchange token available');
      setAcceptanceState('error');
      setErrorMessage(t('invalidLink'));
      return;
    }

    if (invitationError) {
      console.error('Invitation error:', invitationError);
      setAcceptanceState('error');
      setErrorMessage(invitationError.message);
      return;
    }

    if (invitationLoading || !isUserLoaded) {
      setAcceptanceState('loading');
      return;
    }

    // If user is already signed in, check if email matches invitation
    if (user && invitation) {
      const userEmail = user.emailAddresses[0]?.emailAddress?.toLowerCase();
      const invitationEmail = invitation && 'email' in invitation ? invitation.email?.toLowerCase() : undefined;

      // Check if emails match
      if (userEmail && invitationEmail && userEmail !== invitationEmail) {
        // Email mismatch - need to sign out and sign in with correct account
        setAcceptanceState('email_mismatch');

        // Sign out the current user
        if (!isSigningOut) {
          setIsSigningOut(true);
          handleSignOutForEmailMismatch();
        }
        return;
      }

      // If the webhook already accepted the invitation, treat as success
      if (invitation.status === 'accepted') {
        const restaurant = Array.isArray(invitation.restaurant)
          ? invitation.restaurant[0]
          : invitation.restaurant;
        if (restaurant?._id) {
          localStorage.setItem('auto_select_restaurant_id', restaurant._id);
        }
        try {
          sessionStorage.removeItem('pending_invitation_exchange_token');
          sessionStorage.removeItem('pending_invitation_token');
        } catch {}
        setAcceptanceState('success');
        setTimeout(() => {
          router.push('/dashboard');
        }, 2000);
        return;
      }

      // Emails match (or user doesn't have email yet), proceed with acceptance
      // Once: a failure is shown, not retried in a loop.
      if (!autoAcceptedRef.current) {
        autoAcceptedRef.current = true;
        handleAcceptInvitation();
      }
    } else if (invitation && !user) {
      // User needs to sign up
      setAcceptanceState('needs_signup');
    }
  }, [exchangeToken, tokenResolved, invitation, invitationError, invitationLoading, user, isUserLoaded, handleAcceptInvitation, isSigningOut, handleSignOutForEmailMismatch, isSettled, t, router]);

  // Get restaurant info helper
  const getRestaurant = () => {
    if (!invitation) return null;
    return Array.isArray(invitation.restaurant)
      ? invitation.restaurant[0]
      : invitation.restaurant;
  };

  // Loading state
  if (acceptanceState === 'loading') {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-8">
        <TasteoLogo className="h-16 w-16 text-black mb-6" />
        <h1 className="text-xl font-bold text-gray-900 mb-2">{t('processingTitle')}</h1>
        <p className="text-gray-600 text-sm mb-6">{t('processingDescription')}</p>
        <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
      </div>
    );
  }

  // Error state
  if (acceptanceState === 'error') {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-8">
        <AlertCircle className="w-16 h-16 text-red-500 mb-6" />
        <h1 className="text-3xl font-black text-red-600 mb-4">{t('errorTitle')}</h1>
        <p className="text-gray-600 text-base mb-8 text-center max-w-md">{errorMessage}</p>
        <Link href="/">
          <Button className="h-12 px-8 bg-orange-500 hover:bg-orange-600 text-white text-base font-medium rounded-md">
            {t('goToHomepage')}
          </Button>
        </Link>
      </div>
    );
  }

  // Success state
  if (acceptanceState === 'success') {
    const restaurant = getRestaurant();

    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-8">
        <CheckCircle2 className="w-16 h-16 text-green-500 mb-6" />
        <h1 className="text-3xl font-black text-green-600 mb-4">{t('successTitle')}</h1>
        <p className="text-gray-600 text-base mb-6">
          {t('successJoined', { restaurant: restaurant?.name ?? '' })}
        </p>
        <p className="text-sm text-gray-500 mb-4">{t('successRedirecting')}</p>
        <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
      </div>
    );
  }

  // Email mismatch state
  if (acceptanceState === 'email_mismatch' && invitation) {
    const currentUserEmail = user?.emailAddresses[0]?.emailAddress;
    const invitationEmail = 'email' in invitation ? invitation.email ?? '' : '';

    return (
      <div className="min-h-screen bg-white">
        {/* Header */}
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
            <div className="flex justify-center mb-6">
              <AlertCircle className="w-16 h-16 text-amber-500" />
            </div>
            <h1 className="text-3xl font-black text-amber-600 mb-4 text-center">{t('wrongAccountTitle')}</h1>
            <p className="text-gray-600 text-base mb-8 text-center">{t('wrongAccountDescription')}</p>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2 mb-6">
              <p className="text-sm text-amber-800">
                <strong>{t('currentlySignedIn')}</strong> {currentUserEmail}
              </p>
              <p className="text-sm text-amber-800">
                <strong>{t('invitationFor')}</strong> {invitationEmail}
              </p>
            </div>

            <div className="space-y-2 mb-8">
              <p className="text-sm text-gray-600">
                {t('signInWithCorrect')} <strong>{invitationEmail}</strong>
              </p>
              <p className="text-sm text-gray-500">
                {t('signedOutMessage')}
              </p>
            </div>

            {isSigningOut ? (
              <div className="flex items-center justify-center gap-2 text-sm text-gray-600">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t('signingOut')}</span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <Link href={`/sign-in?redirect_url=${encodeURIComponent('/invite/accept')}`}>
                  <Button className="w-full h-12 bg-orange-500 hover:bg-orange-600 text-white text-base font-medium rounded-md">
                    {t('signInWith', { email: invitationEmail })}
                  </Button>
                </Link>
                <Link href="/">
                  <Button variant="outline" className="w-full h-12 text-base font-medium rounded-md">
                    {t('goToHomepage')}
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Needs signup state — custom sign-up form
  if (acceptanceState === 'needs_signup' && invitation) {
    const restaurant = getRestaurant();
    const invitationEmail = 'email' in invitation ? invitation.email ?? '' : '';
    const invitationRole = roleLabel('role' in invitation ? invitation.role ?? '' : '');
    const signInRedirect = `/sign-in?redirect_url=${encodeURIComponent('/invite/accept')}`;

    return (
      <div className="min-h-screen bg-white">
        {/* Clerk CAPTCHA container - required for bot protection */}
        <div id="clerk-captcha"></div>

        {/* Header */}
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
                {pendingVerification
                  ? t('verifyYourEmail')
                  : t('invitedToJoin', { restaurant: restaurant?.name ?? '' })}
              </h1>
              <p className="text-gray-600 text-base">
                {pendingVerification
                  ? t('verificationSent', { email: invitationEmail })
                  : t('createAccountToJoin', { role: invitationRole })}
              </p>
            </div>

            {/* Invitation context banner */}
            {!pendingVerification && (
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 mb-6">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-orange-800">
                  <span><strong>{restaurant?.name}</strong></span>
                  <span className="text-orange-300">|</span>
                  <span>{invitationEmail}</span>
                  <span className="text-orange-300">|</span>
                  <span>{t('invitedAs')} <strong>{invitationRole}</strong></span>
                </div>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSignUpSubmit} className="space-y-6">
              {pendingVerification ? (
                <div className="space-y-4">
                  <label className="text-sm font-medium text-gray-700 block text-center">
                    {t('verificationCodeLabel')}
                  </label>
                  <div className="flex justify-center">
                    <InputOTP
                      maxLength={6}
                      value={verificationCode}
                      onChange={(value) => setVerificationCode(value)}
                      autoFocus
                    >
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
                    label={tSignUp('emailLabel')}
                    type="email"
                    value={invitationEmail}
                    onChange={() => {}}
                    readOnly
                    className="opacity-70"
                  />

                  <InsetInput
                    label={tSignUp('passwordLabel')}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tSignUp('passwordPlaceholder')}
                    required
                  />

                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="terms"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-gray-300"
                    />
                    <label htmlFor="terms" className="text-sm text-gray-600">
                      {tSignUp('termsPrefix')}{' '}
                      <a
                        href={TERMS_URL ?? MARKETING_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-orange-500 hover:underline"
                      >
                        {tSignUp('terms')}
                      </a>
                      {' '}{tSignUp('termsAnd')}{' '}
                      <a
                        href={PRIVACY_URL ?? MARKETING_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-orange-500 hover:underline"
                      >
                        {tSignUp('privacyPolicy')}
                      </a>
                      .
                    </label>
                  </div>
                </>
              )}

              {signUpError && (
                <div className="text-sm text-red-600 bg-red-50 p-3 rounded">
                  {signUpError}
                </div>
              )}

              <Button
                type="submit"
                disabled={signUpLoading}
                className="w-full h-12 bg-orange-500 hover:bg-orange-600 text-white text-base font-medium rounded-md"
              >
                {signUpLoading
                  ? t('pleaseWait')
                  : pendingVerification
                  ? t('verifyButton')
                  : t('createAccount')}
              </Button>

              {pendingVerification && (
                <div className="text-center text-sm text-gray-600">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingVerification(false);
                      setVerificationCode('');
                      setSignUpError('');
                    }}
                    className="text-orange-500 hover:underline font-medium"
                  >
                    {t('goBack')}
                  </button>
                </div>
              )}

              {!pendingVerification && (
                <div className="text-center text-sm text-gray-600">
                  {t('alreadyHaveAccount')}{' '}
                  <Link
                    href={signInRedirect}
                    className="text-orange-500 hover:underline font-medium"
                  >
                    {t('signInLink')}
                  </Link>
                  .
                </div>
              )}
            </form>

            {/* Bottom branding */}
            <div className="mt-16 flex items-center justify-center text-sm text-gray-500">
              <TasteoBranding className="scale-50 opacity-60 -mr-8" />
              <span className="mx-3">&bull;</span>
              <span>{msg("Soluciones de menú digital para restaurantes modernos")}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
