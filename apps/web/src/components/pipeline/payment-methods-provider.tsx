'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { PipelinePaymentMethod } from '@/lib/pipeline/payment-methods';

const PaymentMethodsContext = createContext<PipelinePaymentMethod[]>([]);

export function PaymentMethodsProvider({
  children,
  methods,
}: {
  children: ReactNode;
  methods: PipelinePaymentMethod[];
}) {
  return (
    <PaymentMethodsContext.Provider value={methods}>
      {children}
    </PaymentMethodsContext.Provider>
  );
}

export function usePaymentMethods() {
  return useContext(PaymentMethodsContext);
}
