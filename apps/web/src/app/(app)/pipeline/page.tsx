import { PipelineBoard } from '@/components/pipeline/pipeline-board';
import { PaymentMethodsProvider } from '@/components/pipeline/payment-methods-provider';
import { getCurrentUser } from '@/lib/auth/current-user';
import type { PipelineSearchParams } from '@/lib/pipeline/filters';
import {
  loadPipelineData,
  loadPipelinePaymentMethods,
} from '@/lib/pipeline/page-data';
import { loadVisitDialogData } from '@/lib/agenda/page-data';
import { createClient } from '@/lib/supabase/server';

type PipelinePageProps = {
  searchParams: Promise<PipelineSearchParams>;
};

export default async function PipelinePage({
  searchParams,
}: PipelinePageProps) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  const supabase = await createClient();
  const [data, visitDialogData, paymentMethods] = await Promise.all([
    loadPipelineData(supabase, params, user.id, user.permissions),
    loadVisitDialogData(supabase, user.id, user.permissions),
    loadPipelinePaymentMethods(supabase),
  ]);

  return (
    <PaymentMethodsProvider methods={paymentMethods}>
      <PipelineBoard
        canClaim={user.permissions.includes('contacts.claim')}
        data={data}
        visitDialogData={visitDialogData}
      />
    </PaymentMethodsProvider>
  );
}
