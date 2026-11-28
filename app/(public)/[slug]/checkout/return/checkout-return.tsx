"use client";

import { msg } from '@/lib/i18n/msg';
import { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Check, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCreateOrderFromCheckoutSession } from '@/lib/hooks/use-guest-orders';
import { useCartStore } from '@/lib/store/cart-store';

export function CheckoutReturn() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = params.slug as string;
  const t = useTranslations('payment');

  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'processing'>('loading');
  const [message, setMessage] = useState<string>('');
  const [sessionNumber, setSessionNumber] = useState<string>('');

  const { clearCart } = useCartStore();
  const createOrderMutation = useCreateOrderFromCheckoutSession();

  useEffect(() => {
    const sessionId = searchParams.get('session_id');

    if (!sessionId) {
      setStatus('error');
      setMessage('No session ID found');
      return;
    }

    const processPayment = async () => {
      try {
        setStatus('processing');

        // Create order using the checkout session
        // Get guest token from localStorage
        const guestToken = localStorage.getItem(`guest_token_${slug}`) || '';

        const result = await createOrderMutation.mutateAsync({
          sessionId: sessionId,
          guestToken: guestToken,
        });

        if (result.success) {
          setStatus('success');
          setSessionNumber('orderId' in result ? String(result.orderId) : '');
          setMessage('Order created successfully');
          clearCart();
        } else {
          throw new Error(result.message || 'Failed to create order');
        }

      } catch (error) {
        console.error('Error processing payment:', error);
        setStatus('error');
        setMessage(error instanceof Error ? error.message : 'Unknown error occurred');
      }
    };

    processPayment();
  }, [searchParams, createOrderMutation, clearCart, slug]);

  const handleBackToMenu = () => {
    router.push(`/${slug}/menu`);
  };

  if (status === 'loading' || status === 'processing') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md mx-auto p-6">
          <Loader2 className="w-16 h-16 text-primary animate-spin mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            {status === 'loading' ? 'Loading...' : 'Processing Payment...'}
          </h1>
          <p className="text-gray-600">
            {status === 'loading'
              ? 'Please wait while we load your payment status.'
              : 'Please wait while we process your order.'}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md mx-auto p-6">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <Check className="w-12 h-12 text-green-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-4">
            {t('success.title')}
          </h1>
          <p className="text-gray-600 mb-6">
            {t('success.description')}
          </p>
          {sessionNumber && (
            <div className="bg-gray-100 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-gray-700">
                {t('success.sessionNumber')} <span className="font-mono">{sessionNumber}</span>
              </p>
            </div>
          )}
          <button
            onClick={handleBackToMenu}
            className="inline-flex items-center gap-2 bg-brand-gradient text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('success.backToMenu')}
          </button>
        </div>
      </div>
    );
  }

  // Error state
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center max-w-md mx-auto p-6">
        <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <AlertCircle className="w-12 h-12 text-red-600" />
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-4">
          {msg("Error en el pago")}
        </h1>
        <p className="text-gray-600 mb-6">
          {message || 'An error occurred while processing your payment. Please contact support if this continues.'}
        </p>
        <button
          onClick={handleBackToMenu}
          className="inline-flex items-center gap-2 bg-brand-gradient text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          {msg("Volver al menú")}
        </button>
      </div>
    </div>
  );
}