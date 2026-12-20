import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import {
  buildCityPattern,
  buildSearchClauses,
  type ContactFilters,
} from './filters';
import { ptBR } from '@/lib/i18n/pt-BR';

export type ContactQueryFilters = ContactFilters & {
  currentUserId: string;
  excludeAnonymized?: boolean;
};

const contactFields =
  'id,name,phone_e164,city,stage_id,stage_entered_at,assignee_kind,assignee_user_id,source_type,source_detail_id,model_interest_id,lost_reason_id,lost_at,opt_out,status,is_demo,notes,last_inbound_at,last_outbound_at,created_at,updated_at,anonymized_at,in_goiania,purchase_type,payment_interest,color_interest,usage,daily_distance_km,contact_tags(tag_id)';

export function buildContactsQuery(
  supabase: SupabaseClient<Database>,
  filters: ContactQueryFilters,
) {
  let query = filters.etiqueta
    ? supabase
        .from('contacts')
        .select(
          'id,name,phone_e164,city,stage_id,stage_entered_at,assignee_kind,assignee_user_id,source_type,source_detail_id,model_interest_id,lost_reason_id,lost_at,opt_out,status,is_demo,notes,last_inbound_at,last_outbound_at,created_at,updated_at,anonymized_at,in_goiania,purchase_type,payment_interest,color_interest,usage,daily_distance_km,contact_tags_filter:contact_tags!inner(tag_id),contact_tags(tag_id)',
          { count: 'exact' },
        )
        .eq('contact_tags_filter.tag_id', filters.etiqueta)
    : supabase.from('contacts').select(contactFields, { count: 'exact' });

  if (
    filters.q?.trim().toLocaleLowerCase('pt-BR') ===
    ptBR.contacts.anonymize.label.toLocaleLowerCase('pt-BR')
  ) {
    query = query.not('anonymized_at', 'is', null);
  } else if (filters.q) {
    query = query.or(buildSearchClauses(filters.q).join(','));
  }

  if (filters.excludeAnonymized) {
    query = query.is('anonymized_at', null);
  }

  if (filters.etapa === 'fora') {
    query = query.is('stage_id', null);
  } else if (filters.etapa) {
    query = query.eq('stage_id', filters.etapa);
  }

  if (filters.responsavel === 'eu') {
    query = query.eq('assignee_user_id', filters.currentUserId);
  } else if (filters.responsavel === 'nenhum') {
    query = query.eq('assignee_kind', 'none');
  } else if (filters.responsavel === 'ia') {
    query = query.eq('assignee_kind', 'ai');
  } else if (filters.responsavel) {
    query = query.eq('assignee_user_id', filters.responsavel);
  }

  if (filters.origem) {
    query = query.eq('source_type', filters.origem);
  }
  if (filters.detalhe) {
    query = query.eq('source_detail_id', filters.detalhe);
  }
  if (filters.modelo) {
    query = query.eq('model_interest_id', filters.modelo);
  }
  if (filters.cidade) {
    query = query.ilike('city', buildCityPattern(filters.cidade));
  }
  if (filters.optout !== undefined) {
    query = query.eq('opt_out', filters.optout);
  }
  if (filters.status) {
    query = query.eq(
      'status',
      filters.status === 'cliente' ? 'customer' : 'lead',
    );
  }

  return query.order('updated_at', { ascending: false });
}
