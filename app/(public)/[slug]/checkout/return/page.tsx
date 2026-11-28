import { Suspense } from 'react';
import { CheckoutReturn } from './checkout-return';

export default function CheckoutReturnPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin w-8 h-8 border-3 border-primary border-t-transparent rounded-full"></div>
      </div>
    }>
      <CheckoutReturn />
    </Suspense>
  );
}