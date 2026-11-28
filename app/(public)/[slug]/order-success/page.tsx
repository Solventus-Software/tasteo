"use client";

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Check, AlertCircle, ArrowLeft, ClipboardList } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useVerifyOrderStatus, useOrderDetails } from '@/lib/hooks/use-guest-orders';
import { OrderItemsList } from '@/components/orders/order-items-list';
import { useCartStore } from '@/lib/store/cart-store';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';
import { StoredOrderData } from '../types';

export default function OrderSuccessPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = params.slug as string;
  const t = useTranslations('publicOrders.confirmation');
  const tPaymentStatus = useTranslations('publicOrders.paymentStatus');

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [orderId, setOrderId] = useState<string>('');
  const [guestToken, setGuestToken] = useState<string>('');
  const [storedOrderData, setStoredOrderData] = useState<StoredOrderData | null>(null);

  // Get guest token from localStorage
  useEffect(() => {
    const token = localStorage.getItem(`guest_token_${slug}`);
    if (token) {
      setGuestToken(token);
    }
  }, [slug]);

  // Get cart store actions
  const { clearCart } = useCartStore();

  // Server-side order verification query (Convex)
  const verifyOrderData = useVerifyOrderStatus(
    orderId || undefined,
    searchParams.get('payment_intent_id') || searchParams.get('payment_intent') || undefined,
    (orderId && guestToken) ? guestToken : undefined
  );

  // Get full order details including cart items (Convex)
  const orderDetailsData = useOrderDetails(
    (orderId && guestToken && status === 'success') ? orderId : undefined,
    (orderId && guestToken && status === 'success') ? guestToken : undefined
  );

  // Create query-like objects for compatibility
  const verifyOrderQuery = {
    data: verifyOrderData,
    error: null as Error | null,
    isLoading: verifyOrderData === undefined && orderId && guestToken,
    isError: false,
  };

  const orderDetailsQuery = {
    data: orderDetailsData,
    error: null as Error | null,
    isLoading: orderDetailsData === undefined && orderId && guestToken && status === 'success',
    isError: false,
  };

  useEffect(() => {
    const orderIdParam = searchParams.get('order_id');
    const redirectStatus = searchParams.get('redirect_status');
    const paymentMethod = searchParams.get('payment_method');

    // Basic validation - we need at least an order ID
    if (!orderIdParam) {
      setStatus('error');
      return;
    }

    // Check if payment explicitly failed (for redirect payments)
    if (redirectStatus === 'failed') {
      setStatus('error');
      return;
    }

    setOrderId(orderIdParam);

    // Special handling for cash orders - they should be treated as successful immediately
    if (paymentMethod === 'cash' && orderIdParam && guestToken) {
      setStatus('success');

      // Get stored order data from temp storage or userOrders
      let storedOrderJson = localStorage.getItem(`order_${orderIdParam}`);

      // If temp storage is empty (page reload), try to get from userOrders
      if (!storedOrderJson) {
        const userOrders = JSON.parse(localStorage.getItem('userOrders') || '[]');
        const existingOrder = userOrders.find((o: StoredOrderData) => o.orderId === orderIdParam);
        if (existingOrder) {
          storedOrderJson = JSON.stringify(existingOrder);
        }
      }

      if (storedOrderJson) {
        const orderData = JSON.parse(storedOrderJson);
        orderData.paymentMethod = 'cash';
        orderData.paymentStatus = 'pending';

        // Ensure createdAt is set for proper display
        if (!orderData.createdAt) {
          orderData.createdAt = new Date().toISOString();
        }

        // Store for display
        setStoredOrderData(orderData);

        // Save to user orders
        const existingOrders = JSON.parse(localStorage.getItem('userOrders') || '[]');
        if (!existingOrders.find((order: StoredOrderData) => order.orderId === orderIdParam)) {
          existingOrders.unshift(orderData);
          const updatedOrders = existingOrders.slice(0, 20);
          localStorage.setItem('userOrders', JSON.stringify(updatedOrders));
        }

        // Clean up temporary storage
        localStorage.removeItem(`order_${orderIdParam}`);
      }

      clearCart();
    }
  }, [searchParams, guestToken, clearCart, slug]);

  // Secure URL cleanup - remove sensitive payment data from URL
  const cleanupUrl = useCallback(() => {
    const currentUrl = new URL(window.location.href);
    let needsCleanup = false;

    // Remove sensitive parameters while keeping safe ones
    const sensitiveParams = [
      'payment_intent_client_secret',
      'payment_intent',
      'payment_intent_id',
      'setup_intent',
      'setup_intent_client_secret'
    ];

    sensitiveParams.forEach(param => {
      if (currentUrl.searchParams.has(param)) {
        currentUrl.searchParams.delete(param);
        needsCleanup = true;
      }
    });

    // Only keep order_id and redirect_status for minimal functionality
    if (needsCleanup) {
      // Use replaceState to avoid adding to browser history
      window.history.replaceState({}, '', currentUrl.toString());
    }
  }, []);

  // Handle server verification result
  useEffect(() => {
    if (verifyOrderQuery.data) {
      // Server confirmed the order is valid and paid/confirmed
      setStatus('success');

      // Get stored order data from temp storage or userOrders
      const orderId = verifyOrderQuery.data?.orderId;
      let storedOrderJson = orderId ? localStorage.getItem(`order_${orderId}`) : null;

      // If temp storage is empty (page reload), try to get from userOrders
      if (!storedOrderJson && orderId) {
        const userOrders = JSON.parse(localStorage.getItem('userOrders') || '[]');
        const existingOrder = userOrders.find((o: StoredOrderData) => o.orderId === orderId);
        if (existingOrder) {
          storedOrderJson = JSON.stringify(existingOrder);
        }
      }

      if (storedOrderJson) {
        const orderData = JSON.parse(storedOrderJson);
        orderData.paymentMethod = verifyOrderQuery.data.paymentMethod || 'unknown';
        orderData.paymentStatus = verifyOrderQuery.data.paymentStatus || 'pending';

        // Ensure createdAt is set for proper display
        if (!orderData.createdAt) {
          orderData.createdAt = new Date().toISOString();
        }

        // Store for display
        setStoredOrderData(orderData);

        // Save to user orders
        const existingOrders = JSON.parse(localStorage.getItem('userOrders') || '[]');
        if (orderId && !existingOrders.find((order: StoredOrderData) => order.orderId === orderId)) {
          existingOrders.unshift(orderData);
          const updatedOrders = existingOrders.slice(0, 20);
          localStorage.setItem('userOrders', JSON.stringify(updatedOrders));
        }

        // Clean up temporary storage
        if (orderId) {
          localStorage.removeItem(`order_${orderId}`);
        }
      }

      // Clear cart after successful payment confirmation
      clearCart();

      cleanupUrl();
    } else if (verifyOrderQuery.error) {
      // Server rejected the order (invalid, unauthorized, etc.)
      setStatus('error');
      console.error('Order verification failed:', verifyOrderQuery.error.message);
      cleanupUrl();
    } else if (orderId && !guestToken && !verifyOrderQuery.isLoading) {
      // Never mark order success without a verified guest token
      setStatus('error');
      cleanupUrl();
    }
  }, [verifyOrderQuery.data,verifyOrderQuery.isError, verifyOrderQuery.error, verifyOrderQuery.isLoading, orderId, guestToken, cleanupUrl, clearCart, slug]);

  const handleBackToMenu = () => {
    router.push(`/${slug}/menu`);
  };

  const handleViewOrders = () => {
    router.push(`/${slug}/orders`);
  };

  if (status === 'loading') {
    return <TasteoLoadingScreen isLoading={true} />;
  }

  if (status === 'success') {
    const orderDetails = orderDetailsQuery.data;

    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="max-w-2xl mx-auto px-4">
          {/* Success Header */}
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <Check className="w-12 h-12 text-green-600" />
            </div>
            <h1 className="text-3xl font-bold text-gray-900 mb-4">
              {t('title')}
            </h1>
            <p className="text-gray-600 mb-6">
              {t('subtitle')}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-row gap-3 mb-8 justify-center">
            <button
              onClick={handleBackToMenu}
              className="inline-flex items-center justify-center gap-2 text-white px-4 sm:px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all text-sm sm:text-base"
              style={{
                background: 'linear-gradient(135deg, #FF944D 0%, #F74557 100%)'
              }}
            >
              <ArrowLeft className="w-4 h-4" />
              {t('backToMenu')}
            </button>
            <button
              onClick={handleViewOrders}
              className="inline-flex items-center justify-center gap-2 bg-white border-2 border-gray-300 text-gray-700 px-4 sm:px-6 py-3 rounded-xl font-semibold hover:border-gray-400 hover:shadow-md transition-all text-sm sm:text-base"
            >
              <ClipboardList className="w-4 h-4" />
              {t('viewOrders')}
            </button>
          </div>

          {/* Order Information Card */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 mb-6">
            <div className="p-6">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900">{t('details')}</h2>
                {(storedOrderData?.orderCode || orderId) && (
                  <p className="text-sm text-gray-500">
                    #{storedOrderData?.orderCode || orderId.slice(0, 8)}
                  </p>
                )}
              </div>

              {/* Customer Info */}
              {(orderDetails?.customerEmail || storedOrderData?.customerEmail) && (
                <div className="mb-4 p-3 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-600">
                    {t('confirmationSent')} <span className="font-medium">{orderDetails?.customerEmail || storedOrderData?.customerEmail}</span>
                  </p>
                </div>
              )}

              {/* Order Items - Use stored cart items instead of server response */}
              {storedOrderData?.cartItems && storedOrderData.cartItems.length > 0 && (
                <div className="mb-4">
                  <OrderItemsList
                    items={storedOrderData.cartItems}
                    showPrices={false}
                    className="bg-gray-50 rounded-lg p-4"
                  />
                </div>
              )}

              {/* Payment Status */}
              <div className="flex justify-between items-center pt-4 border-t border-gray-200">
                <span className="text-sm font-medium text-gray-900">{t('paymentStatus')}</span>
                <span className={`text-sm font-medium px-2 py-1 rounded-full ${
                  (orderDetails?.paymentStatus || storedOrderData?.paymentStatus) === 'paid'
                    ? 'bg-green-100 text-green-800'
                    : 'bg-yellow-100 text-yellow-800'
                }`}>
                  {tPaymentStatus((orderDetails?.paymentStatus || storedOrderData?.paymentStatus) || 'pending')}
                </span>
              </div>
            </div>
          </div>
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
          Error en el Pedido
        </h1>
        <p className="text-gray-600 mb-6">
          Hubo un problema con tu pedido. Por favor, contacta con el restaurante.
        </p>
        <button
          onClick={handleBackToMenu}
          className="inline-flex items-center gap-2 text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all"
          style={{
            background: 'linear-gradient(135deg, #FF944D 0%, #F74557 100%)'
          }}
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al Menú
        </button>
      </div>
    </div>
  );
}
