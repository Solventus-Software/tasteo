'use client';

import { fetchCurrentAccount } from '@/lib/utils/current-account';
import type { Id } from '@/convex/_generated/dataModel';
import { msg } from '@/lib/i18n/msg';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from 'convex/react';
import { useUser, useClerk } from '@clerk/nextjs';
import { useLocale, useTranslations } from 'next-intl';
import { api } from '@/convex/_generated/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { dateLocale } from '@/lib/utils/date-fns-locale';

const EXCHANGE_STORAGE_KEY = 'pending_client_invitation_exchange_token';

export default function ClientInviteAcceptPage() {
  const t = useTranslations('auth.clientInvitation');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoaded } = useUser();
  const clerk = useClerk();

  const [exchangeToken, setExchangeToken] = useState<string | null>(null);
  const [tokenResolved, setTokenResolved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const inFlightRef = useRef(false);

  const createExchangeToken = useMutation(api.platformAdmin.createClientInvitationExchangeToken);
  const acceptWithExchangeToken = useMutation(api.platformAdmin.acceptClientInviteWithExchangeToken);

  const invite = useQuery(
    api.platformAdmin.getClientInviteByExchangeToken,
    exchangeToken ? { exchangeToken } : 'skip'
  );

  const rawToken = searchParams?.get('token');
  const exchangeFromUrl = searchParams?.get('invite');

  useEffect(() => {
    const scrubUrl = () => {
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      if (url.searchParams.has('token')) {
        url.searchParams.delete('token');
      }
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    };

    const resolveToken = async () => {
      if (exchangeFromUrl?.trim()) {
        const normalized = exchangeFromUrl.trim();
        setExchangeToken(normalized);
        setTokenResolved(true);
        try {
          sessionStorage.setItem(EXCHANGE_STORAGE_KEY, normalized);
        } catch {}
        scrubUrl();
        return;
      }

      try {
        const persisted = sessionStorage.getItem(EXCHANGE_STORAGE_KEY);
        // A freshly opened link wins over what an earlier visit left behind.
        if (persisted && !rawToken?.trim()) {
          setExchangeToken(persisted);
          setTokenResolved(true);
          return;
        }
      } catch {}

      if (!rawToken?.trim()) {
        setTokenResolved(true);
        return;
      }

      if (inFlightRef.current) {
        return;
      }

      inFlightRef.current = true;
      try {
        const result = await createExchangeToken({ token: rawToken.trim() });
        setExchangeToken(result.exchangeToken);
        setTokenResolved(true);
        try {
          sessionStorage.setItem(EXCHANGE_STORAGE_KEY, result.exchangeToken);
        } catch {}
        scrubUrl();
      } catch (error) {
        setTokenResolved(true);
        setErrorMessage(error instanceof Error ? error.message : t('invalidLink'));
      } finally {
        inFlightRef.current = false;
      }
    };

    void resolveToken();

  }, [exchangeFromUrl, rawToken, createExchangeToken, t]);

  const inviteStatus = useMemo(() => {
    if (!tokenResolved || isAccepting) return 'loading';
    if (errorMessage) return 'error';
    if (!exchangeToken) return 'error';
    if (invite === undefined) return 'loading';
    if (!invite) return 'error';
    if (invite.status === 'pending') return 'pending';
    if (invite.status === 'accepted') return 'accepted';
    return invite.status;
  }, [tokenResolved, isAccepting, errorMessage, exchangeToken, invite]);

  const handleAccept = async () => {
    if (!exchangeToken || !user || !invite || invite.status !== 'pending') {
      return;
    }

    setIsAccepting(true);
    setErrorMessage(null);

    try {
      const currentUser = await fetchCurrentAccount();
      if (!currentUser) {
        throw new Error(t('accountFailed'));
      }

      const result = await acceptWithExchangeToken({
        exchangeToken,
        userId: currentUser._id as Id<'users'>,
      });

      try {
        sessionStorage.removeItem(EXCHANGE_STORAGE_KEY);
      } catch {}

      if (result?.restaurantId) {
        localStorage.setItem('auto_select_restaurant_id', String(result.restaurantId));
      }

      router.replace('/dashboard');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t('acceptFailed'));
      setIsAccepting(false);
    }
    // On success it stays busy until the dashboard opens: the spent link no
    // longer resolves and would show as an error.
  };

  const signInRedirect = exchangeToken
    ? `/sign-in?redirect_url=${encodeURIComponent(`/invite/client/accept?invite=${exchangeToken}`)}`
    : '/sign-in';
  const signUpRedirect = exchangeToken
    ? `/sign-up?redirect_url=${encodeURIComponent(`/invite/client/accept?invite=${exchangeToken}`)}`
    : '/sign-up';

  if (inviteStatus === 'loading') {
    return <p className="p-10 text-center text-sm text-slate-600">{msg("Cargando invitación...")}</p>;
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-2xl items-center px-4 py-10">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>{msg("Invitación")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {inviteStatus === 'error' ? (
            <>
              <p className="text-sm text-red-600">
                {errorMessage || t('unavailable')}
              </p>
              <Button asChild>
                <Link href="/">{msg("Volver al inicio")}</Link>
              </Button>
            </>
          ) : inviteStatus === 'expired' || inviteStatus === 'cancelled' ? (
            <p className="text-sm text-slate-600">{t(inviteStatus)}</p>
          ) : inviteStatus === 'accepted' ? (
            <>
              <p className="text-sm text-slate-600">{msg("Esta invitación ya se ha aceptado.")}</p>
              <Button asChild>
                <Link href="/dashboard">{msg("Ir al panel")}</Link>
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                {t.rich('invited', { restaurant: invite?.restaurant_name ?? '', strong: (chunks) => <strong>{chunks}</strong> })}
              </p>
              <p className="text-sm text-slate-600">{t('email', { email: invite?.email ?? '' })}</p>
              {invite?.expires_at ? (
                <p className="text-xs text-slate-500">
                  {t('expires', { date: new Date(invite.expires_at).toLocaleString(dateLocale(locale)) })}
                </p>
              ) : null}

              {!isLoaded ? (
                <p className="text-sm text-slate-500">{msg("Comprobando tu cuenta...")}</p>
              ) : !user ? (
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href={signInRedirect}>{msg("Inicia sesión para aceptar")}</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={signUpRedirect}>{msg("Crear cuenta")}</Link>
                  </Button>
                </div>
              ) : user.primaryEmailAddress?.emailAddress?.toLowerCase() !== invite?.email?.toLowerCase() ? (
                <div className="space-y-2">
                  <p className="text-sm text-red-600">
                    {t('wrongAccount', { current: user.primaryEmailAddress?.emailAddress ?? '', invited: invite?.email ?? '' })}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      await clerk.signOut({ redirectUrl: signInRedirect });
                    }}
                  >
                    {msg("Cerrar sesión y usar la cuenta correcta")}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Button type="button" onClick={() => void handleAccept()} disabled={isAccepting}>
                    {isAccepting ? t('accepting') : t('accept')}
                  </Button>
                  {errorMessage ? <p className="text-sm text-red-600">{errorMessage}</p> : null}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
