'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';
import { CreditCard, DollarSign, ExternalLink, Pencil, X, Check, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { formatCurrency } from '@/lib/utils/currency';
import { dateFnsLocale } from '@/lib/utils/date-fns-locale';
import { useUpdatePaymentDetails } from '@/lib/hooks/use-orders';

type Order = {
  _id: string;
  payment_status: string;
  payment_method?: string | null;
  stripe_payment_intent_id?: string | null;
  stripe_refund_id?: string | null;
  completed_at?: number | null;
  paid_at?: number | null;
  created_at: number;
  total_amount?: number;
  discount_amount?: number;
  cash_amount?: number | null;
  card_amount?: number | null;
};

type PaymentDetailsCardProps = {
  order: Order;
  canEdit?: boolean;
};

const isSplitPayment = (
  cashAmount?: number | null,
  cardAmount?: number | null
) => (cashAmount ?? 0) > 0 && (cardAmount ?? 0) > 0;

export function PaymentDetailsCard({ order, canEdit = false }: PaymentDetailsCardProps) {
  const t = useTranslations('orders.paymentDetails');
  const tOrders = useTranslations('orders');
  const tButtons = useTranslations('common.buttons');
  const locale = useLocale();

  /** Unknown values are shown as they are stored. */
  const label = (group: 'paymentStatuses' | 'paymentMethods', value: string) => {
    const key = `${group}.${value}`;
    return tOrders.has(key) ? tOrders(key) : value;
  };

  const isPaid = order.payment_status === 'paid';
  const isRefunded = order.payment_status === 'refunded';
  const paymentDate = order.paid_at || order.completed_at || order.created_at;
  const isStripePayment = !!order.stripe_payment_intent_id;

  const [isEditing, setIsEditing] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<'cash' | 'card'>(
    (order.payment_method === 'cash' || order.payment_method === 'card')
      ? order.payment_method
      : 'cash'
  );
  const [isSplit, setIsSplit] = useState(isSplitPayment(order.cash_amount, order.card_amount));
  const [cashInput, setCashInput] = useState('');
  const [cardInput, setCardInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const { mutate: updatePayment } = useUpdatePaymentDetails();

  const effectiveTotal = Math.max(0, (order.total_amount ?? 0) - (order.discount_amount ?? 0));
  const hasSplitAmounts = isSplitPayment(order.cash_amount, order.card_amount);
  const showEditButton = canEdit && isPaid && !isStripePayment;

  const handleStartEdit = () => {
    const method = (order.payment_method === 'cash' || order.payment_method === 'card')
      ? order.payment_method
      : 'cash';
    setSelectedMethod(method);
    const split = isSplitPayment(order.cash_amount, order.card_amount);
    setIsSplit(split);
    if (split) {
      setCashInput(String((order.cash_amount ?? 0) / 100));
      setCardInput(String((order.card_amount ?? 0) / 100));
    } else {
      setCashInput(method === 'cash' ? String(effectiveTotal / 100) : '0');
      setCardInput(method === 'card' ? String(effectiveTotal / 100) : '0');
    }
    setIsEditing(true);
  };

  const handleCancel = () => {
    setIsEditing(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (isSplit) {
        const cashCents = Math.round(parseFloat(cashInput || '0') * 100);
        const cardCents = Math.round(parseFloat(cardInput || '0') * 100);
        const dominant: 'cash' | 'card' = cashCents >= cardCents ? 'cash' : 'card';
        await updatePayment({
          orderId: order._id,
          paymentMethod: dominant,
          cashAmount: cashCents,
          cardAmount: cardCents,
        });
      } else {
        await updatePayment({
          orderId: order._id,
          paymentMethod: selectedMethod,
        });
      }
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const cashCents = Math.round(parseFloat(cashInput || '0') * 100);
  const cardCents = Math.round(parseFloat(cardInput || '0') * 100);
  const splitSum = cashCents + cardCents;
  const splitValid = splitSum === effectiveTotal;

  const handleCashChange = (value: string) => {
    setCashInput(value);
    const cash = Math.round(parseFloat(value || '0') * 100);
    const remaining = Math.max(0, effectiveTotal - cash);
    setCardInput(String(remaining / 100));
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle className="text-lg flex items-center gap-2 dark:text-foreground">
          <DollarSign className="h-5 w-5" />
          {t('title')}
          {showEditButton && !isEditing && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-8 px-3 text-muted-foreground hover:text-foreground"
              onClick={handleStartEdit}
            >
              <Pencil className="h-3.5 w-3.5 mr-1.5" />
              {tButtons('edit')}
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {isEditing ? (
          <div className="space-y-5">
            {/* Simple mode: toggle buttons */}
            <div className="space-y-3">
              <Label className="text-base font-medium">{t('method')}</Label>
              <div className="flex gap-3">
                <Button
                  variant={!isSplit && selectedMethod === 'cash' ? 'default' : 'outline'}
                  size="lg"
                  className="flex-1"
                  onClick={() => {
                    setSelectedMethod('cash');
                    setIsSplit(false);
                  }}
                >
                  {tOrders('paymentMethods.cash')}
                </Button>
                <Button
                  variant={!isSplit && selectedMethod === 'card' ? 'default' : 'outline'}
                  size="lg"
                  className="flex-1"
                  onClick={() => {
                    setSelectedMethod('card');
                    setIsSplit(false);
                  }}
                >
                  {tOrders('paymentMethods.card')}
                </Button>
              </div>
            </div>

            {/* Split toggle */}
            <div className="flex items-center justify-between py-1">
              <Label htmlFor="split-toggle" className="text-base font-medium">
                {t('splitPayment')}
              </Label>
              <Switch
                id="split-toggle"
                checked={isSplit}
                onCheckedChange={(checked) => {
                  setIsSplit(checked);
                  if (checked) {
                    if (hasSplitAmounts) {
                      setCashInput(String((order.cash_amount ?? 0) / 100));
                      setCardInput(String((order.card_amount ?? 0) / 100));
                      return;
                    }

                    if (selectedMethod === 'cash') {
                      setCashInput(String(effectiveTotal / 100));
                      setCardInput('0');
                    } else {
                      setCashInput('0');
                      setCardInput(String(effectiveTotal / 100));
                    }
                    return;
                  }

                  const currentCash = Math.round(parseFloat(cashInput || '0') * 100);
                  const currentCard = Math.round(parseFloat(cardInput || '0') * 100);
                  setSelectedMethod(currentCard > currentCash ? 'card' : 'cash');
                }}
              />
            </div>

            {/* Split amounts */}
            {isSplit && (
              <div className="space-y-4 rounded-lg border p-4">
                <div className="text-sm text-muted-foreground">
                  {t('total', { amount: formatCurrency(effectiveTotal) })}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cash-amount" className="text-base">
                    {tOrders('paymentMethods.cash')}
                  </Label>
                  <Input
                    id="cash-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashInput}
                    onChange={(e) => handleCashChange(e.target.value)}
                    placeholder="0.00"
                    className="h-11 text-base"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="card-amount" className="text-base">
                    {tOrders('paymentMethods.card')}
                  </Label>
                  <Input
                    id="card-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cardInput}
                    onChange={(e) => setCardInput(e.target.value)}
                    placeholder="0.00"
                    className="h-11 text-base"
                  />
                </div>
                {!splitValid && (
                  <p className="text-sm text-destructive">
                    {t('splitMismatch', {
                      total: formatCurrency(effectiveTotal),
                      current: formatCurrency(splitSum),
                    })}
                  </p>
                )}
              </div>
            )}

            {/* Save / Cancel */}
            <div className="flex gap-3 pt-2">
              <Button
                size="lg"
                className="flex-1"
                onClick={handleSave}
                disabled={isSaving || (isSplit && !splitValid)}
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Check className="h-4 w-4 mr-2" />
                )}
                {tButtons('save')}
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="flex-1"
                onClick={handleCancel}
                disabled={isSaving}
              >
                <X className="h-4 w-4 mr-2" />
                {tButtons('cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Payment Status */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-base font-medium dark:text-foreground">{t('status')}</span>
                <Badge
                  variant={isPaid ? 'default' : isRefunded ? 'outline' : 'outline'}
                  className={`text-sm px-3 py-1 ${
                    isPaid
                      ? 'bg-green-500 hover:bg-green-600'
                      : isRefunded
                        ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300'
                        : ''
                  }`}
                >
                  {label('paymentStatuses', order.payment_status)}
                </Badge>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-base font-medium dark:text-foreground">{t('method')}</span>
                <div className="flex items-center gap-2">
                  {isStripePayment ? (
                    <>
                      <CreditCard className="h-4 w-4 text-muted-foreground" />
                      <span className="text-base dark:text-foreground">Stripe</span>
                    </>
                  ) : (
                    <>
                      <DollarSign className="h-4 w-4 text-muted-foreground" />
                      <span className="text-base dark:text-foreground">
                        {hasSplitAmounts
                          ? label('paymentMethods', 'split')
                          : order.payment_method
                            ? label('paymentMethods', order.payment_method)
                            : t('manual')}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Split payment details */}
              {hasSplitAmounts && (
                <div className="space-y-2 rounded-lg bg-muted/50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-base text-muted-foreground">{tOrders('paymentMethods.cash')}</span>
                    <span className="text-base font-medium dark:text-foreground">
                      {formatCurrency(order.cash_amount!)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-base text-muted-foreground">{tOrders('paymentMethods.card')}</span>
                    <span className="text-base font-medium dark:text-foreground">
                      {formatCurrency(order.card_amount!)}
                    </span>
                  </div>
                </div>
              )}

              {(isPaid || isRefunded) && paymentDate && (
                <div className="flex items-center justify-between">
                  <span className="text-base font-medium dark:text-foreground">{t('date')}</span>
                  <span className="text-base text-muted-foreground">
                    {format(new Date(paymentDate), 'dd MMM yyyy, HH:mm', {
                      locale: dateFnsLocale(locale),
                    })}
                  </span>
                </div>
              )}
            </div>

            {/* Stripe Payment Details */}
            {order.stripe_payment_intent_id && (
              <>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-base font-medium dark:text-foreground">{t('stripePayment')}</span>
                  <a
                    href={`https://dashboard.stripe.com/payments/${order.stripe_payment_intent_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-base text-primary hover:underline flex items-center gap-2"
                  >
                    {t('viewDetails')}
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </>
            )}

            {/* Refund Details */}
            {isRefunded && order.stripe_refund_id && (
              <>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-base font-medium dark:text-foreground">
                    {t('stripeRefund')}
                  </span>
                  <a
                    href={`https://dashboard.stripe.com/refunds/${order.stripe_refund_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-base text-primary hover:underline flex items-center gap-2"
                  >
                    {t('viewRefund')}
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </>
            )}

            {/* Pending Payment Notice */}
            {!isPaid && !isRefunded && (
              <>
                <Separator />
                <div className="rounded-lg bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 p-4">
                  <p className="text-base text-yellow-800 dark:text-yellow-200">
                    {t('pendingNotice')}
                  </p>
                </div>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
