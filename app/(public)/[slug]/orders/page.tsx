"use client";

import { msg } from '@/lib/i18n/msg';
import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Clock, ClipboardList, RefreshCw, CheckCircle2, UtensilsCrossed, Check, X, AlertCircle } from 'lucide-react';
import { UserOrder } from '../types';
import { usePublicRestaurantConvex } from '@/lib/hooks/use-public-menu';
import { useTableOrders } from '@/lib/hooks/use-guest-orders';
import { StripeElementsModal } from '@/components/restaurant/stripe-elements-modal';
import { useSession } from '@/lib/hooks/use-session';
import { TasteoLoadingScreen } from '@/components/restaurant/tasteo-loading-screen';
import { formatCurrency } from '@/lib/utils/currency';
import './orders.css';


interface OrderCardProps {
  order: UserOrder;
  formatTime: (dateString: string) => string;
  formatPrice: (price: number) => string;
  t: (key: string) => string;
  tOrderStatus: (key: string) => string;
  tPayment: (key: string) => string;
  isSelected?: boolean;
  onSelectToggle?: (orderId: string) => void;
  canPayTable?: boolean;
}

function OrderCard({ order, formatTime, formatPrice, t, tOrderStatus, tPayment, isSelected = false, onSelectToggle, canPayTable = false }: OrderCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  // Treat both 'paid' and 'authorized' as paid (authorized means payment approved, waiting for capture)
  const isPaid = order.paymentStatus === 'paid' || order.paymentStatus === 'authorized';
  const showCheckbox = !isPaid && onSelectToggle && canPayTable; // Only show checkbox if payment is enabled
  const isUserOrder = order.isUserOrder;

  // Get fulfillment status icon and class
  const getFulfillmentStatus = () => {
    const status = order.status || 'pending';
    switch (status) {
      case 'delivered':
      case 'completed':
        return {
          icon: <CheckCircle2 className="fulfillment-status-icon" />,
          className: 'delivered',
          text: tOrderStatus(status === 'completed' ? 'completed' : 'delivered')
        };
      case 'ready':
      case 'preparing':
        return {
          icon: <UtensilsCrossed className="fulfillment-status-icon" />,
          className: status === 'ready' ? 'ready' : 'confirmed',
          text: tOrderStatus(status)
        };
      case 'accepted':
        return {
          icon: <CheckCircle2 className="fulfillment-status-icon" />,
          className: 'confirmed',
          text: tOrderStatus('accepted')
        };
      case 'pending':
      default:
        return {
          icon: <Clock className="fulfillment-status-icon" />,
          className: 'pending',
          text: tOrderStatus('pending')
        };
    }
  };

  const fulfillmentStatus = getFulfillmentStatus();

  return (
    <div className={`order-card ${isPaid ? 'paid' : 'unpaid'}`}>
      {/* Main Order Info - Always Visible */}
      <div className="order-card-content">
        {/* Order Header */}
        <div className="flex justify-between items-start">
          {/* Left Column: Identifier & Status */}
          <div 
            className="flex-1 cursor-pointer"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <h3 className="order-id">
              #{order.orderCode || order.orderId.slice(0, 8)}
            </h3>
            
            {/* Fulfillment Status */}
            {order.status && (
              <div className="mt-1">
                <span className={`fulfillment-status ${fulfillmentStatus.className}`}>
                  {fulfillmentStatus.icon}
                  {fulfillmentStatus.text}
                </span>
              </div>
            )}
          </div>

          {/* Right Column: Financials & Checkbox */}
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end">
              <p className="order-price">
                {formatPrice(order.totalAmount)}
              </p>
            </div>
            
            {/* Checkbox - Only for unpaid orders */}
            {showCheckbox && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectToggle?.(order.orderId);
                }}
                className="order-checkbox"
                aria-label={isSelected ? 'Deselect order' : 'Select order'}
              >
                {isSelected ? (
                  <div className="order-checkbox-selected">
                    <Check className="w-4 h-4 text-white" />
                  </div>
                ) : (
                  <div className="order-checkbox-unselected" />
                )}
              </button>
            )}
            </div>
          </div>

        {/* Meta Details: Time • Payment Method - Full Width Container */}
        <div
          className="flex items-center justify-between w-full cursor-pointer"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <p className="order-meta">
            {formatTime(order.createdAt)}{canPayTable && ` • ${tPayment(order.paymentMethod || 'unknown')}`}
            </p>
          {/* Your Order Indicator - On the far right side */}
          {isUserOrder && (
            <span className="text-xs font-medium text-gray-500">
              {t('yourOrder') || 'Your order'}
                </span>
              )}
        </div>
      </div>

      {/* Expandable Details */}
      {isExpanded && (
        <div className="order-expanded">
          {/* Order Items */}
          {order.cartItems && order.cartItems.length > 0 && (
            <div className="ordered-items">
              <h4 className="text-xs font-medium text-gray-600 mb-3 uppercase tracking-wide">{t('items')}</h4>
              <div className="space-y-2">
                {order.cartItems.map((item) => {
                  const isStructuredMenu = !!item.structured_menu_id;
                  const hasCourses = (item.courses?.length || 0) > 0;
                  
                  // Calculate price
                  const basePricePerUnit = item.price;
                  const totalOptionsAdjustment = item.options?.reduce((sum, option) =>
                    sum + (option.priceAdjustment * option.quantity), 0
                  ) || 0;
                  const totalPricePerUnit = basePricePerUnit + totalOptionsAdjustment;
                  const totalItemPrice = totalPricePerUnit * item.quantity;

                  return (
                    <div key={item.id}>
                      <div className="order-item-row">
                        <div className="flex-1">
                          <span className="order-item-name">{item.name}</span>
                          
                          {/* Regular item options */}
                          {!isStructuredMenu && item.options && item.options.length > 0 && (
                            <div className="mt-1">
                              {item.options.map((option, optIndex) => (
                                <div key={optIndex} className="order-item-modifier">
                                  + {option.optionName}
                                  {option.quantity > 1 && ` (x${option.quantity})`}
                                </div>
                              ))}
                            </div>
                          )}
                          
                          {/* Structured menu courses */}
                          {isStructuredMenu && hasCourses && (
                            <div className="mt-1 space-y-1">
                              {item.courses?.map((course, courseIndex) => (
                                <div key={courseIndex}>
                                  <div className="order-item-modifier font-medium">{course.name}:</div>
                                  {course.selectedItems.map((selectedItem, itemIndex) => (
                                    <div key={itemIndex} className="ml-2">
                                      <div className="order-item-modifier">• {selectedItem.name}</div>
                                      {selectedItem.options && selectedItem.options.length > 0 && (
                                        <div className="ml-4">
                                          {selectedItem.options.map((option, optionIndex) => (
                                            <div key={optionIndex} className="order-item-modifier">
                                              + {option.optionName}
                                              {option.quantity > 1 && ` (x${option.quantity})`}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {/* Only show price if there are multiple items in the order */}
                        {order.cartItems && order.cartItems.length > 1 && (
                          <span className="order-item-price">{formatPrice(totalItemPrice)}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tip Breakdown */}
          {(() => {
            const tipAmount = order.tipAmount ?? 0;
            if (tipAmount > 0) {
              return (
                <div className="breakdown-section">
                  <div className="breakdown-row">
                  <span>{t('breakdown.subtotal')}:</span>
                    <span>{formatPrice(order.subtotalAmount || (order.totalAmount - tipAmount))}</span>
                </div>
                  <div className="breakdown-row">
                  <span>{t('breakdown.tip')}:</span>
                    <span>{formatPrice(tipAmount)}</span>
                </div>
                  <div className="breakdown-total">
                  <span>{t('breakdown.total')}:</span>
                  <span>{formatPrice(order.totalAmount)}</span>
                </div>
              </div>
              );
            }
            return null;
          })()}
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = params.slug as string;

  const t = useTranslations('publicOrders');
  const tOrderStatus = useTranslations('publicOrders.orderStatus');
  const tPayment = useTranslations('publicOrders.payment');

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  const [isCreatingPaymentIntent, setIsCreatingPaymentIntent] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState<{
    amount: number;
    orderCount: number;
  } | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Get session and restaurant data
  const { guestToken, tableNumber } = useSession(slug);
  // Use Convex for restaurant data - it handles caching automatically
  const { restaurant } = usePublicRestaurantConvex(slug);

  // Check if table payments are enabled
  const canPayTable = restaurant?.can_pay_table ?? false;
  // Placed orders are paid online by card; without cards the guest pays the staff.
  const canPayOnline = canPayTable && (restaurant?.can_pay_card ?? false);

  // Fetch table orders directly from Convex
  const tableOrdersData = useTableOrders(guestToken || undefined);
  const isLoadingTableOrders = tableOrdersData === undefined && !!guestToken;
  const isLoading = isLoadingTableOrders;

  // Manual refetch by forcing component re-render (Convex auto-updates)
  const [, setRefreshKey] = useState(0);
  const refetchTableOrders = useCallback(() => {
    setRefreshKey(prev => prev + 1);
  }, []);

  // Transform server orders to UserOrder format
  const orders = useMemo(() => {
    if (!tableOrdersData || !Array.isArray(tableOrdersData)) return [];

    // Define the expected item type from getTableOrders response
    interface TableOrderItem {
      _id: string;
      menu_item_id: string;
      quantity: number;
      unit_price: number;
      total_price: number;
      special_instructions?: string;
      menuItem: { name: string; price: number; image_url?: string } | null;
      selectedOptions?: Array<{
        groupId: string;
        groupName: string;
        optionId: string;
        optionName: string;
        priceAdjustment: number;
        quantity: number;
      }>;
    }

    return tableOrdersData.map(order => ({
      orderId: order._id,
      orderCode: order.code,
      totalAmount: order.total_amount ?? 0,
      remainingDue: order.remaining_due,
      subtotalAmount: order.subtotal ?? 0,
      tipAmount: 0,
      paymentStatus: order.payment_status,
      paymentMethod: order.payment_method,
      status: order.status,
      createdAt: new Date(order.created_at).toISOString(),
      restaurantSlug: slug,
      // Map items to cartItems format expected by OrderCard
      cartItems: order.items?.map((item: TableOrderItem) => ({
        id: item._id.toString(),
        menuItemId: item.menu_item_id?.toString(),
        name: item.menuItem?.name ?? 'Unknown Item',
        price: item.unit_price ?? item.menuItem?.price ?? 0,
        quantity: item.quantity,
        image_url: item.menuItem?.image_url,
        // Map options to the format expected by OrderCard
        options: item.selectedOptions?.map(opt => ({
          groupId: opt.groupId,
          groupName: opt.groupName,
          optionId: opt.optionId,
          optionName: opt.optionName,
          priceAdjustment: opt.priceAdjustment,
          quantity: opt.quantity,
        })) ?? [],
      })) ?? [],
      isUserOrder: true, // All orders in this view are user orders
    })) as UserOrder[];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableOrdersData, slug]);

  // Memoize calculated totals
  const { grandTotal, amountDue } = useMemo(() => {
    const grand = orders.reduce((sum, order) => sum + order.totalAmount, 0);
    return {
      grandTotal: grand,
      amountDue: orders.reduce((sum, order) => sum + (order.remainingDue ?? 0), 0),
    };
  }, [orders]);

  // Memoize selected orders total
  const selectedOrdersTotal = useMemo(() => {
    return orders
      .filter(order => selectedOrderIds.includes(order.orderId))
      .reduce((sum, order) => sum + (order.remainingDue ?? 0), 0);
  }, [orders, selectedOrderIds]);


  // Handle payment redirect success/failure
  useEffect(() => {
    const redirectStatus = searchParams.get('redirect_status');
    const orderIdsParam = searchParams.get('order_ids');

    if (redirectStatus && orderIdsParam) {
      if (redirectStatus === 'succeeded') {
        const paidOrderIds = orderIdsParam.split(',');
        const paidAmount = orders
          .filter(order => paidOrderIds.includes(order.orderId))
          .reduce((sum, order) => sum + order.totalAmount, 0);

        setPaymentSuccess({
          amount: paidAmount,
          orderCount: paidOrderIds.length
        });

        // Clean up URL
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete('payment_intent');
        newUrl.searchParams.delete('payment_intent_client_secret');
        newUrl.searchParams.delete('redirect_status');
        newUrl.searchParams.delete('order_ids');
        window.history.replaceState({}, '', newUrl.toString());

        // Wait for webhook, then refresh orders
        setTimeout(() => {
          refetchTableOrders();
        }, 2000);
      } else if (redirectStatus === 'failed') {
        setPaymentError(t('paymentError.failed') || 'Payment failed. Please try again.');

        // Clean up URL
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete('payment_intent');
        newUrl.searchParams.delete('payment_intent_client_secret');
        newUrl.searchParams.delete('redirect_status');
        newUrl.searchParams.delete('order_ids');
        window.history.replaceState({}, '', newUrl.toString());
      }
    }
  }, [searchParams, orders, t, refetchTableOrders]);

  const serverTableNumber = tableOrdersData?.[0]?.current_table_number;

  // Smart refresh with debouncing and rate limiting
  const lastRefreshTime = useRef<number>(0);
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);
  const RATE_LIMIT_MS = 3000; // Minimum 3 seconds between actual fetches
  const DEBOUNCE_MS = 500; // Wait 500ms after last click before fetching

  const handleRefresh = useCallback(() => {
    // Always show loading state immediately for good UX
    setIsRefreshing(true);

    // Clear any existing debounce timer
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    // Debounce the actual fetch
    debounceTimer.current = setTimeout(async () => {
      const now = Date.now();
      const timeSinceLastRefresh = now - lastRefreshTime.current;

      // Check rate limiting
      if (timeSinceLastRefresh < RATE_LIMIT_MS) {
        setIsRateLimited(true);
        setIsRefreshing(false);

        // Clear rate limit message after showing it briefly
        setTimeout(() => setIsRateLimited(false), 2000);
        return;
      }

      // Actually fetch
      try {
        await refetchTableOrders();
        lastRefreshTime.current = Date.now();
      } catch (error) {
        console.error('Refresh failed:', error);
      } finally {
        setIsRefreshing(false);
        setIsRateLimited(false);
      }
    }, DEBOUNCE_MS);
  }, [refetchTableOrders]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, []);

  const handleBackToMenu = () => {
    router.push(`/${slug}/menu`);
  };

  const handleToggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds(prev => 
      prev.includes(orderId) 
        ? prev.filter(id => id !== orderId)
        : [...prev, orderId]
    );
  };

  // Get selected orders (memoized)
  const selectedOrders = orders.filter(order => selectedOrderIds.includes(order.orderId));

  // Create cart data for payment modal (simplified format for Stripe)
  const paymentCartData = {
    items: selectedOrders.flatMap(order => 
      (order.cartItems || []).map(item => ({
        menuItemId: item.menuItemId || item.structured_menu_id || 'unknown',
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        selectedOptions: {}
      }))
    ),
    total: selectedOrdersTotal,
    tipAmount: 0 // Orders already include tips
  };

  // Handle payment initiation
  const handleInitiatePayment = async () => {
    if (!restaurant || !guestToken || selectedOrderIds.length === 0) {
      return;
    }

    setIsCreatingPaymentIntent(true);

    try {
      // Create payment intent for selected orders
      const response = await fetch('/api/stripe/create-payment-intent-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          orderIds: selectedOrderIds,
          restaurantSlug: slug,
          restaurant: restaurant,
          guestToken: guestToken,
          totalAmount: selectedOrdersTotal,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create payment intent');
      }

      const data = await response.json();
      setPaymentClientSecret(data.client_secret);
      setShowPaymentModal(true);
    } catch (error) {
      console.error('Error creating payment intent:', error);
      const errorMsg = error instanceof Error ? error.message : 'Failed to initiate payment';
      setPaymentError(errorMsg);
      // Auto-dismiss error after 5 seconds
      setTimeout(() => {
        setPaymentError(null);
      }, 5000);
    } finally {
      setIsCreatingPaymentIntent(false);
    }
  };

  // Handle payment error
  const handlePaymentError = (error: string) => {
    setPaymentError(error);
    setShowPaymentModal(false);
    setPaymentClientSecret(null);
    
    // Auto-dismiss error after 5 seconds
    setTimeout(() => {
      setPaymentError(null);
    }, 5000);
  };

  // Handle payment success - webhook will update orders, we just show success and refresh
  const handlePaymentSuccess = async () => {
    const paidAmount = selectedOrdersTotal;
    const paidOrderCount = selectedOrderIds.length;

    // Clear selection and close modal
    setSelectedOrderIds([]);
    setShowPaymentModal(false);
    setPaymentClientSecret(null);

    // Show success message
    setPaymentSuccess({
      amount: paidAmount,
      orderCount: paidOrderCount
    });

    // Auto-dismiss success message after 4 seconds
    setTimeout(() => {
      setPaymentSuccess(null);
    }, 4000);

    // Wait for webhook to process, then refresh orders
    setTimeout(() => {
      refetchTableOrders();
    }, 2000);
  };

  // Handle payment modal close
  const handleClosePaymentModal = () => {
    setShowPaymentModal(false);
    setPaymentClientSecret(null);
  };

  // Format price from cents to localized currency string
  const formatPrice = (priceInCents: number): string => {
    return formatCurrency(priceInCents);
  };

  const formatTime = (dateString: string): string => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  };


  if (isLoading) {
    return <TasteoLoadingScreen isLoading={true} />;
  }

  return (
    <div className="min-h-screen bg-white orders-page">
      {/* Header - Clean and minimal like checkout */}
      <div className="bg-white border-b border-gray-100">
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center gap-4">
            <button
              onClick={handleBackToMenu}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </button>
            <div className="flex flex-col">
            <h1 className="text-lg font-medium text-gray-900">{t('title')}</h1>
              {(serverTableNumber || tableNumber) && (
                <p className="text-xs text-gray-500 mt-0.5">
                  {t('tableNumber')} {serverTableNumber || tableNumber}
                </p>
              )}
            </div>
          </div>

          {/* Refresh Button with Rate Limit Indicator */}
          <div className="relative">
            <button
              onClick={handleRefresh}
              className={`p-1.5 hover:bg-gray-50 rounded-lg transition-colors ${isRateLimited ? 'opacity-50' : ''}`}
              aria-label={msg("Actualizar pedidos")}
              title={isRateLimited ? 'Please wait a moment before refreshing again' : msg("Actualizar pedidos")}
            >
              <RefreshCw
                className={`w-4 h-4 ${isRateLimited ? 'text-orange-400' : 'text-gray-400'} ${isRefreshing ? 'animate-spin' : ''}`}
              />
            </button>
            {isRateLimited && (
              <div className="absolute top-full right-0 mt-1 px-2 py-1 bg-orange-100 text-orange-700 text-xs rounded whitespace-nowrap shadow-sm z-10">
                {msg("Espera un momento...")}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="px-4 py-3 space-y-3">
        {/* Total Summary Card */}
        <div className="orders-header-summary">
          {/* Financial Column - Right Aligned */}
          <div className="flex justify-end">
            <div className="text-right">
              {/* Grand Total */}
              <p className="text-xs text-gray-600 mb-1 uppercase tracking-wide">{t('total')}</p>
              <p className="grand-total">
                {formatPrice(grandTotal)}
              </p>

              {/* Amount Due - Only show when can_pay_table is enabled */}
              {canPayTable && (
                <>
                  {amountDue > 0 ? (
                    <>
                      <p className="text-xs text-gray-600 mb-1 mt-3 uppercase tracking-wide">{t('amountDue.label')}</p>
                      <p className="amount-due">
                        {formatPrice(amountDue)}
                      </p>
                    </>
                  ) : (
                    <p className="amount-due paid-full mt-3">
                      {t('amountDue.paidFull')}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {orders.length === 0 ? (
          <div className="text-center py-16">
            <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h2 className="text-base font-medium text-gray-900 mb-2">
              {t('empty.title')}
            </h2>
            <p className="text-sm text-gray-500 mb-6">
              {t('empty.description')}
            </p>
            <button
              onClick={handleBackToMenu}
              className="bg-black text-white px-6 py-3 rounded-full font-medium text-sm hover:bg-gray-800 transition-colors"
            >
              {t('empty.button')}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--orders-spacing-card-gap)', paddingBottom: selectedOrderIds.length > 0 && canPayOnline ? '100px' : '0' }}>
            {orders.map((order) => (
              <OrderCard
                key={order.orderId}
                order={order}
                formatTime={formatTime}
                formatPrice={formatPrice}
                t={t}
                tOrderStatus={tOrderStatus}
                tPayment={tPayment}
                isSelected={selectedOrderIds.includes(order.orderId)}
                onSelectToggle={canPayOnline ? handleToggleOrderSelection : undefined}
                canPayTable={canPayTable}
              />
            ))}
          </div>
        )}
      </div>

      {/* Sticky Footer - Pay Button (only if table payments enabled) */}
      {canPayOnline && selectedOrderIds.length > 0 && (
        <div className="orders-pay-footer">
          <button
            onClick={handleInitiatePayment}
            disabled={isCreatingPaymentIntent || !restaurant || !guestToken}
            className="orders-pay-button"
          >
            {isCreatingPaymentIntent ? t('processing') : t('paySelected', { amount: formatPrice(selectedOrdersTotal) })}
          </button>
        </div>
      )}

      {/* Stripe Payment Modal (only if table payments enabled) */}
      {canPayOnline && showPaymentModal && paymentClientSecret && restaurant && guestToken && selectedOrderIds.length > 0 && (
        <StripeElementsModal
          isOpen={showPaymentModal}
          onClose={handleClosePaymentModal}
          restaurantSlug={slug}
          cartData={paymentCartData}
          enableCashPayment={false} // Cash payment not available for existing orders - only card payment
          restaurant={restaurant}
          guestToken={guestToken}
          orderId={selectedOrderIds[0]} // Use first order ID for compatibility
          onPaymentSuccess={handlePaymentSuccess}
          onPaymentError={handlePaymentError}
          clientSecret={paymentClientSecret} // Use externally created payment intent
          returnUrl={`${window.location.origin}/${slug}/orders?redirect_status=succeeded&order_ids=${selectedOrderIds.join(',')}`}
        />
      )}

      {/* Payment Success Overlay */}
      {paymentSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setPaymentSuccess(null)}
          />
          
          {/* Success Card */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full animate-slide-up">
            {/* Close Button */}
            <button
              onClick={() => setPaymentSuccess(null)}
              className="absolute top-4 right-4 p-2 hover:bg-gray-100 rounded-full transition-colors"
            >
              <X className="w-5 h-5 text-gray-400" />
            </button>

            {/* Success Icon */}
            <div className="flex justify-center mb-6">
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center">
                <CheckCircle2 className="w-12 h-12 text-green-600" />
              </div>
            </div>

            {/* Success Message */}
            <div className="text-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">
                {t('paymentSuccess.title') || 'Payment Successful'}
              </h2>
              <p className="text-gray-600 text-sm mb-4">
                {paymentSuccess.orderCount === 1 
                  ? (t('paymentSuccess.descriptionOne') || `You've successfully paid for 1 order`)
                  : (t('paymentSuccess.descriptionMany', { count: paymentSuccess.orderCount }) || 
                      `You've successfully paid for ${paymentSuccess.orderCount} orders`)}
              </p>
            </div>

            {/* Payment Details */}
            <div className="bg-gray-50 rounded-xl p-4 mb-6">
              <div className="flex justify-between items-center">
                <span className="text-gray-600 text-sm">
                  {t('paymentSuccess.amountPaid') || 'Amount Paid'}
                </span>
                <span className="text-2xl font-bold text-gray-900">
                  {formatPrice(paymentSuccess.amount)}
                </span>
              </div>
            </div>

            {/* Close Button */}
            <button
              onClick={() => setPaymentSuccess(null)}
              className="w-full bg-black text-white py-3 rounded-xl font-medium hover:bg-gray-800 transition-colors"
            >
              {t('paymentSuccess.close') || 'Close'}
            </button>
          </div>
        </div>
      )}

      {/* Payment Error Overlay */}
      {paymentError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setPaymentError(null)}
          />
          
          {/* Error Card */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full animate-slide-up">
            {/* Close Button */}
            <button
              onClick={() => setPaymentError(null)}
              className="absolute top-4 right-4 p-2 hover:bg-gray-100 rounded-full transition-colors"
            >
              <X className="w-5 h-5 text-gray-400" />
            </button>

            {/* Error Icon */}
            <div className="flex justify-center mb-6">
              <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center">
                <AlertCircle className="w-12 h-12 text-red-600" />
              </div>
            </div>

            {/* Error Message */}
            <div className="text-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">
                {t('paymentError.title') || 'Payment Failed'}
              </h2>
              <p className="text-gray-600 text-sm">
                {paymentError}
              </p>
            </div>

            {/* Close Button */}
            <button
              onClick={() => setPaymentError(null)}
              className="w-full bg-black text-white py-3 rounded-xl font-medium hover:bg-gray-800 transition-colors"
            >
              {t('paymentError.close') || 'Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

