import { Suspense } from 'react';
import { CheckoutView } from './checkout-view';
import { CheckoutSkeleton } from './checkout-skeleton';

export default function CheckoutPage() {
  return (
    <Suspense fallback={<CheckoutSkeleton />}>
      <CheckoutView />
    </Suspense>
  );
}