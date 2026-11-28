"use client";

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { X, Loader2 } from 'lucide-react';
import {
  Elements,
  useStripe,
  useElements,
  PaymentElement,
  ExpressCheckoutElement
} from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { useTranslations } from 'next-intl';
import { useUpdateOrderPaymentMethod } from '@/lib/hooks/use-guest-orders';
import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { msg } from '@/lib/i18n/msg';
import { PublicRestaurant } from '@/lib/types/public';
import { formatCurrency } from '@/lib/utils/currency';

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

interface StripeElementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurantSlug: string;
  cartData: {
    items: Array<{
      menuItemId: string;
      name: string;
      price: number;
      quantity: number;
      selectedOptions: { [groupId: string]: string[] };
    }>;
    total: number;
    tipAmount?: number;
    email?: string;
  };
  enableCashPayment?: boolean;
  restaurant: PublicRestaurant;
  guestToken: string | null;
  orderId: string;
  onPaymentSuccess?: (paymentIntentId: string) => void; // Optional callback for custom success handling
  onPaymentError?: (error: string) => void; // Optional callback for payment errors
  clientSecret?: string; // Optional: if provided, use this instead of creating a new payment intent
  returnUrl?: string; // Optional: custom return URL for redirects
}

// Payment form component inside Elements provider
interface CartData {
  items: Array<{
    menuItemId: string;
    name: string;
    price: number;
    quantity: number;
    selectedOptions: { [groupId: string]: string[] };
  }>;
  total: number;
}

function PaymentForm({
  restaurantSlug,
  cartData,
  clientSecret,
  enableCashPayment = false,
  restaurant,
  guestToken,
  orderId,
  onPaymentSuccess,
  onPaymentError,
  returnUrl
}: {
  restaurantSlug: string;
  cartData: CartData;
  clientSecret: string;
  enableCashPayment?: boolean;
  restaurant: PublicRestaurant;
  guestToken: string | null;
  orderId: string;
  onPaymentSuccess?: (paymentIntentId: string) => void;
  onPaymentError?: (error: string) => void;
  returnUrl?: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const t = useTranslations('checkout');

  const [isProcessing, setIsProcessing] = useState(false);
  const [isCashProcessing, setIsCashProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [showSuccess, setShowSuccess] = useState(false);
  const [cashSuccess, setCashSuccess] = useState(false);
  const [selectedPaymentType, setSelectedPaymentType] = useState<'stripe' | 'cash' | null>(null);
  const [isStripeReady, setIsStripeReady] = useState(false);
  const contentRef = React.useRef<HTMLFormElement>(null);
  const cashSectionRef = React.useRef<HTMLDivElement>(null);

  const updateOrderPaymentMethodMutation = useUpdateOrderPaymentMethod();

  // Handle clicks outside cash section to deselect cash
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (selectedPaymentType === 'cash' &&
          cashSectionRef.current &&
          !cashSectionRef.current.contains(event.target as Node)) {
        setSelectedPaymentType(null);
      }
    };

    if (selectedPaymentType === 'cash') {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [selectedPaymentType]);

  // Handle regular payment form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements || !restaurant || !guestToken) {
      setErrorMessage(msg('Faltan datos para el pago. Vuelve a intentarlo.'));
      return;
    }

    setIsProcessing(true);
    setErrorMessage(undefined);

    try {
      // Submit the form to prepare payment
      const { error: submitError } = await elements.submit();
      if (submitError) {
        setErrorMessage(submitError.message);
        setIsProcessing(false);
        return;
      }

      // Determine return URL - use custom returnUrl if provided, otherwise default to order-success
      const defaultReturnUrl = returnUrl || `${window.location.origin}/${restaurantSlug}/order-success?order_id=${orderId}`;

      // Confirm the payment
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret,
        redirect: 'if_required',
        confirmParams: {
          return_url: defaultReturnUrl,
        },
      });

      if (error) {
        const errorMsg = error.message || msg('El pago no se ha completado. Inténtalo de nuevo.');
        setErrorMessage(errorMsg);
        // Call error callback if provided
        if (onPaymentError) {
          onPaymentError(errorMsg);
        }
      } else if (paymentIntent && paymentIntent.status === 'succeeded') {
        // Show success animation
        setShowSuccess(true);

        // Use callback if provided, otherwise redirect to success page
        if (onPaymentSuccess) {
          setTimeout(() => {
            onPaymentSuccess(paymentIntent.id);
          }, 800);
        } else {
        // Redirect to success page with order ID
        setTimeout(() => {
          window.location.href = `/${restaurantSlug}/order-success?payment_intent_id=${paymentIntent.id}&order_id=${orderId}`;
        }, 800);
        }
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : msg('El pago no se ha completado. Inténtalo de nuevo.');
      setErrorMessage(errorMsg);
      // Call error callback if provided
      if (onPaymentError) {
        onPaymentError(errorMsg);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Express Checkout configuration
  const expressCheckoutOptions = {
    buttonType: {
      applePay: 'order' as const,
      googlePay: 'order' as const,
    },
    layout: {
      maxColumns: 1,
      maxRows: 1,
    },
  };

  // Handle Express Checkout confirmation
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const onExpressCheckoutConfirm = useCallback(async (event: any) => {
    if (!stripe || !elements || !restaurant || !guestToken) {
      setErrorMessage(msg('Faltan datos para el pago. Vuelve a intentarlo.'));
      if (typeof event.reject === 'function') {
        event.reject();
      }
      return;
    }

    setIsProcessing(true);
    setErrorMessage(undefined);

    try {
      // Determine return URL - use custom returnUrl if provided, otherwise default to order-success
      const defaultReturnUrl = returnUrl || `${window.location.origin}/${restaurantSlug}/order-success?order_id=${orderId}`;
      
      // Confirm the payment with Express Checkout
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret,
        redirect: 'if_required',
        confirmParams: {
          return_url: defaultReturnUrl,
        },
      });

      if (error) {
        const errorMsg = error.message || msg('El pago no se ha completado. Inténtalo de nuevo.');
        setErrorMessage(errorMsg);
        
        // Call error callback if provided
        if (onPaymentError) {
          onPaymentError(errorMsg);
        }

        // Reject the payment if the event has a reject method
        if (typeof event.reject === 'function') {
          event.reject();
        }
      } else if (paymentIntent && paymentIntent.status === 'succeeded') {
        // Show success animation
        setShowSuccess(true);

        // Use callback if provided, otherwise redirect to success page
        if (onPaymentSuccess) {
          setTimeout(() => {
            onPaymentSuccess(paymentIntent.id);
          }, 800);
        } else {
        // Redirect to success page with payment intent ID and order ID
        setTimeout(() => {
          window.location.href = `/${restaurantSlug}/order-success?payment_intent_id=${paymentIntent.id}&order_id=${orderId}`;
        }, 800);
        }
      } else {
        setErrorMessage(msg('No sabemos si el pago se ha completado. Revisa tu pedido antes de volver a pagar.'));

        if (typeof event.reject === 'function') {
          event.reject();
        }
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : msg('El pago no se ha completado. Inténtalo de nuevo.');
      setErrorMessage(errorMsg);
      
      // Call error callback if provided
      if (onPaymentError) {
        onPaymentError(errorMsg);
      }

      if (typeof event.reject === 'function') {
        event.reject();
      }
    } finally {
      setIsProcessing(false);
    }
  }, [stripe, elements, clientSecret, restaurantSlug, orderId, guestToken, restaurant, onPaymentError, onPaymentSuccess, returnUrl]);

  // Handle cash payment selection - expand container and scroll into view
  const handleCashPayment = useCallback(() => {
    if (selectedPaymentType === 'cash') {
      // Deselect cash payment
      setSelectedPaymentType(null);
    } else {
      // Select cash payment - this will expand the container
      setSelectedPaymentType('cash');

      // Scroll into view after expansion animation completes with extra margin
      setTimeout(() => {
        if (cashSectionRef.current) {
          cashSectionRef.current.scrollIntoView({
            behavior: 'smooth',
            block: 'center', // Center with more margin than 'end'
            inline: 'nearest'
          });
        }
      }, 350); // Delay to allow expansion animation to complete
    }
  }, [selectedPaymentType]);

  // Handle cash payment processing (when pay button is clicked)
  const processCashPayment = useCallback(async () => {
    if (!restaurant || !guestToken) {
      setErrorMessage(msg('Faltan datos para el pago. Vuelve a intentarlo.'));
      return;
    }

    setIsCashProcessing(true);
    setErrorMessage(undefined);

    // Add a small delay for better perceived processing time
    await new Promise(resolve => setTimeout(resolve, 600));

    try {
      // Update existing order to cash payment method
      await updateOrderPaymentMethodMutation.mutateAsync({
        orderId,
        guestToken: guestToken!, // Pass guest token for authentication
        paymentMethod: 'cash',
        paymentStatus: 'pending'
      });

      // Success - the mutation throws on error, so if we get here it succeeded
      setCashSuccess(true);
      // Redirect to success page
      setTimeout(() => {
        window.location.href = `/${restaurantSlug}/order-success?order_id=${orderId}&payment_method=cash`;
      }, 800);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsCashProcessing(false);
    }
  }, [orderId, restaurantSlug, updateOrderPaymentMethodMutation, restaurant, guestToken]);

  return (
    <form onSubmit={handleSubmit} className="relative w-full" ref={contentRef}>
      {!isStripeReady && (
        <div className="absolute p-2 inset-0 top-0 h-full w-full z-10 ">

          <div className="flex flex-col items-center space-y-4 w-full">
            <div className="h-12 w-full bg-gray-300 rounded-xl animate-pulse"/>
            <div className="py-2 space-y-3 mt-4 border-t border-gray-200 w-full"/>
          </div>

            <div className="space-y-4 mb-6">
              {[1, 2].map((i) => (
                <div key={i} className="flex gap-3">
                  <div className="flex-shrink-0 w-full h-12 rounded-md bg-gray-200 animate-pulse"></div>
                  <div className="flex-1 min-w-0">
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col items-center space-y-4 w-full">
              <div className="h-12 w-full bg-gray-300 rounded-xl animate-pulse"/>
              <div className="py-2 space-y-3 mt-4 border-t border-gray-200 pb-4 w-full">
                <div className="h-12 w-full bg-gray-300 rounded-xl animate-pulse mt-4"/>
              </div>
            </div>
        </div>
      )}

      <div className={`transition-opacity duration-300 ${isStripeReady ? 'opacity-100' : 'opacity-0'}`}>
        <div className="border-b border-gray-200 pb-6">
          <ExpressCheckoutElement
            options={expressCheckoutOptions}
            onConfirm={onExpressCheckoutConfirm}
          />
        </div>

        {/* Regular Payment Element with invisible wrapper */}
        <div className="space-y-4 pt-4">
        <PaymentElement
          options={{
            layout: "accordion",
            defaultValues: {
              // No default selection
            }
          }}
          onReady={(element) => {
            // Mark Stripe as ready
            setIsStripeReady(true);

            // Listen for payment method changes to auto-scroll and track selection
            element.on('change', (event) => {
              // Update payment method selection state

              if (event.complete === false && event.value?.type) {
                // Payment method selected, scroll to show the form
                setTimeout(() => {
                  if (contentRef.current) {
                    const paymentSection = contentRef.current.querySelector('.space-y-4');
                    if (paymentSection) {
                      paymentSection.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                        inline: 'nearest'
                      });
                    }
                  }
                }, 300); // Small delay to allow expansion animation
              }
            });
          }}
        />

        {/* Stripe Pay Button - Always visible */}
        <button
          type="submit"
          disabled={!stripe || isProcessing}
          className={`w-full font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all duration-150 ease-out transform active:scale-[0.98] active:shadow-inner ${
            showSuccess
              ? "bg-green-500 text-white scale-[1.02] shadow-lg shadow-green-500/25"
              : "bg-gradient-to-r from-gray-900 to-black hover:from-black hover:to-gray-900 disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed disabled:active:scale-100 text-white shadow-lg hover:shadow-xl active:shadow-md"
          }`}
        >
          {showSuccess ? (
            <div className="flex items-center gap-3">
              <span>{t('paymentElement.paymentSuccessful')}</span>
            </div>
          ) : isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t('buttons.processing')}
            </>
          ) : (
            `${t('buttons.pay')} ${formatCurrency(cartData.total)}`
          )}
        </button>

        {/* Cash Payment Option - only visible when cash payment is enabled */}
        {enableCashPayment && (
          <div className="border-t border-gray-200 pt-4 space-y-3 " ref={cashSectionRef}>
            {/* Cash Toggle */}
            <div
              className={`text-center w-full font-semibold py-3 px-3 rounded-lg border transition-all duration-150 ease-out overflow-hidden ${
                selectedPaymentType === 'cash'
                  ? ' text-red-700 border-red-200 bg-red-50'
                  : 'border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
              } ${isProcessing || isCashProcessing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <div
                onClick={handleCashPayment}
                className="transition-all duration-150 ease-out"
              >
                {t('paymentElement.orPayWithCashLater')}
              </div>
              <div className={`transition-all duration-500 ease-out overflow-hidden ${
                selectedPaymentType === 'cash'
                  ? 'max-h-96'
                  : 'max-h-0'
              }`}>
                <div
                  className="p-2 space-y-3 mt-4 border-t border-gray-200 pb-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Clear Description */}
                  <div className="flex space-y-2">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill={'#6b7280'}
                      className='w-16 h-16 opacity-70'
                      viewBox="0 0 512 512">
                      <g data-name="Euro Cash x2">
                        <path d="M378.597 164.506h-200.39c-12.837 0-23.244 9.093-23.244 20.317v2.728h-10.588c-18.865 0-34.216 14.038-34.216 31.29v97.363c0
                          17.252 15.35 31.29 34.216 31.29h200.39c18.866 0 34.217-14.038 34.217-31.29v-13.72c12.658-.183 22.859-9.19
                          22.859-20.299v-97.362c0-11.224-10.406-20.317-23.244-20.317zm-21.56 151.698c0 5.066-5.614 9.345-12.271 9.345h-200.39c-6.654
                          0-12.272-4.28-12.272-9.344v-97.363c0-5.066 5.618-9.346 12.272-9.346h200.39c6.656 0 12.271 4.28 12.271 9.346z"/>
                        <path d="M257.351 291.626a24.125 24.125 0 0 1-21.436-13.134h21.565v-21.945h-21.565a24.086 24.086 0 0 1 37.468-7.037l14.586-16.393a46.01
                          46.01 0 0 0-75.29 23.43H200.7v21.945h11.978a46.011 46.011 0 0 0 75.89 22.888l-14.872-16.137a24.052 24.052 0 0 1-16.346 6.383z"/>
                      </g>
                    </svg>
                    <div className="flex flex-col p-2">
                      <div className="text-xs text-gray-600 font-semibold text-start mb-[0.5lh]">
                        {t('paymentElement.cashDescription')}
                      </div>
                      <div className="text-xs text-gray-600 font-normal text-start">
                        {t('paymentElement.cashDescriptionDetail')}
                      </div>
                    </div>
                  </div>

                  {/* Cash Confirm Button - different styling from Stripe pay button */}
                  <button
                    type="button"
                    onClick={processCashPayment}
                    disabled={isCashProcessing}
                    className={`w-full font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all duration-150 ease-out transform active:scale-[0.98] active:shadow-inner ${
                      cashSuccess
                        ? "bg-green-500 text-white scale-[1.02] shadow-lg shadow-green-500/25"
                        : "bg-white border border-black shadow-lg hover:shadow-xl hover:bg-gray-50 active:shadow-md active:bg-gray-50 disabled:bg-gray-300 disabled:cursor-not-allowed disabled:active:scale-100 disabled:active:shadow-lg disabled:active:bg-gray-400 text-black"
                    }`}
                  >
                    {cashSuccess ? (
                      <div className="flex items-center gap-3">
                        <span>{t('paymentElement.orderConfirmed')}</span>
                      </div>
                    ) : isCashProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('buttons.processing')}
                      </>
                    ) : (
                      t('paymentElement.confirmCashOrder')
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Cash Expanded Section - only visible when cash is selected */}

          </div>
        )}

        {errorMessage && (
          <div className="text-sm text-red-600 bg-red-50 p-3 rounded-lg">
            {errorMessage}
          </div>
        )}
      </div>
      </div>
    </form>
  );
}

export function StripeElementsModal({
  isOpen,
  onClose,
  restaurantSlug,
  cartData,
  enableCashPayment = false,
  restaurant,
  guestToken,
  orderId,
  onPaymentSuccess,
  onPaymentError,
  clientSecret: externalClientSecret,
  returnUrl
}: StripeElementsModalProps) {
  const t = useTranslations('checkout');
  const [clientSecret, setClientSecret] = useState<string | null>(externalClientSecret || null);
  const [error, setError] = useState<string | null>(null);

  // Close modal with Escape key and manage body scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  // Create payment intent (extracted for cleaner effect usage)
  const createPaymentIntent = useCallback(async () => {
    setError(null);

    try {
      const response = await fetch('/api/stripe/create-payment-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          restaurantSlug,
          cartData,
          restaurant,
          guestToken,
          email: cartData.email
        })
      });

      const data = await response.json();

      if (data.client_secret) {
        setClientSecret(data.client_secret);
      } else {
        throw new Error(msg('No se pudo iniciar el pago. Inténtalo de nuevo.'));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : msg('No se pudo iniciar el pago. Inténtalo de nuevo.'));
    }
  }, [orderId, restaurantSlug, cartData, restaurant, guestToken]);

  // Trigger payment intent creation when modal opens (only if not provided externally)
  useEffect(() => {
    if (!isOpen || clientSecret || externalClientSecret) return;
    createPaymentIntent();
  }, [isOpen, clientSecret, externalClientSecret, createPaymentIntent]);

  // Reset state when modal closes (only if using internal payment intent creation)
  useEffect(() => {
    if (!isOpen && !externalClientSecret) {
      setClientSecret(null);
      setError(null);
    }
  }, [isOpen, externalClientSecret]);

  // Update clientSecret if external one changes
  useEffect(() => {
    if (externalClientSecret) {
      setClientSecret(externalClientSecret);
    }
  }, [externalClientSecret]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black opacity-70 backdrop-blur-md"
        onClick={onClose}
      />

      {/* Modal - Slide up from bottom */}
      <div className="absolute inset-x-0 bottom-0 top-28 flex justify-center p-0">
        <div className="w-full max-w-lg bg-white rounded-t-2xl shadow-2xl transform transition-transform duration-300 ease-out animate-slide-up flex flex-col h-full">
          {/* Header */}
          <div className="flex-shrink-0 flex items-center justify-between p-6 border-b border-gray-100">
            <div className="flex items-center gap-1.5 w-full">
              <Image
                src="/stripe/lock.png"
                alt="Secure"
                width={10}
                height={10}
                className="mr-1"
              />
              <span className="text-[10px] text-gray-600">
                {t('paymentElement.guaranteedSafe')} <span className="font-bold">{t('paymentElement.safeSecure')}</span> {t('paymentElement.checkout')}
              </span>
              <a
                href="https://stripe.com"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-opacity"
              >
                <Image
                  src="/stripe/Stripe_Badge_Powered-by-Stripe-Logo.svg"
                  alt="Powered by Stripe"
                  width={90}
                  height={36}
                  className="h-10 w-auto ml-1"
                />
              </a>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-full transition-colors"
            >
              <X className="w-5 h-5 text-gray-400" />
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-6 min-h-0">
            {error ? (
              <div className="text-center py-8">
                <div className="text-red-600 mb-4">
                  <p className="font-semibold">{t('paymentElement.errorCreating')}</p>
                  <p className="text-sm">{error}</p>
                </div>
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg  transition-colors"
                >
                  {t('buttons.close')}
                </button>
              </div>
            ) : clientSecret ? (
              <Elements
                stripe={stripePromise}
                options={{
                  clientSecret,
                  appearance: {
                    theme: 'stripe',
                    variables: {
                      colorPrimary: '#ef4444',
                    },
                  },
                }}
              >
                <PaymentForm
                  restaurantSlug={restaurantSlug}
                  cartData={cartData}
                  clientSecret={clientSecret}
                  enableCashPayment={enableCashPayment}
                  restaurant={restaurant}
                  guestToken={guestToken}
                  orderId={orderId}
                  onPaymentSuccess={onPaymentSuccess}
                  onPaymentError={onPaymentError}
                  returnUrl={returnUrl}
                />
              </Elements>
            ) : (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
