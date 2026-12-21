import { notFound } from 'next/navigation';
import type { Tables } from '@zenthor/db';
import { AutomationMessagesSettings } from '@/components/settings/automation-messages-settings';
import type {
  AutomationImage,
  AutomationMessageImageCode,
} from '@/components/settings/automation-images-field';
import { requireAccess } from '@/lib/auth/require-access';
import { getSignedMediaUrls } from '@/lib/inventory/media-server';
import type { SavedFilePickerItem } from '@/lib/inventory/saved-files';
import { getSavedFilesPickerData } from '@/lib/inventory/saved-files-server';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { createClient } from '@/lib/supabase/server';

const automationImageCodes: AutomationMessageImageCode[] = [
  'M5',
  'M7',
  'M8',
  'M9',
  'M10',
  'M11',
];

function emptyAutomationImages(): Record<
  AutomationMessageImageCode,
  AutomationImage[]
> {
  return { M5: [], M7: [], M8: [], M9: [], M10: [], M11: [] };
}

function isAutomationImageCode(
  code: string,
): code is AutomationMessageImageCode {
  return automationImageCodes.includes(code as AutomationMessageImageCode);
}

function timingObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

export default async function AutomatedMessagesPage() {
  const user = await requireAccess('/ajustes');
  const pagePath = '/ajustes/mensagens-automaticas';
  if (!canAccessSettingsTab(pagePath, user.permissions)) notFound();

  const supabase = await createClient();
  const [settingsResult, automationResult, storeResult, automationMediaResult] =
    await Promise.all([
      supabase
        .from('app_settings')
        .select('automations_enabled, auto_lost_days')
        .eq('id', 1)
        .maybeSingle(),
      supabase
        .from('automation_messages')
        .select('code, enabled, template, timing, ai_written')
        .in('code', ['M5', 'M7', 'M8', 'M9', 'M10', 'M11']),
      supabase
        .from('store_settings')
        .select('store_name')
        .eq('id', 1)
        .maybeSingle(),
      supabase
        .from('automation_message_media')
        .select('code, position, source_media_id, saved_file_id')
        .order('code')
        .order('position'),
    ]);
  const m5 = automationResult.data?.find(({ code }) => code === 'M5');
  const m7 = automationResult.data?.find(({ code }) => code === 'M7');
  const m8 = automationResult.data?.find(({ code }) => code === 'M8');
  const m9 = automationResult.data?.find(({ code }) => code === 'M9');
  const m10 = automationResult.data?.find(({ code }) => code === 'M10');
  const m11 = automationResult.data?.find(({ code }) => code === 'M11');
  const m5Timing = timingObject(m5?.timing);
  const m7Timing = timingObject(m7?.timing);
  const m9Timing = timingObject(m9?.timing);
  const m10Timing = timingObject(m10?.timing);
  const m9Days = Array.isArray(m9Timing.days)
    ? m9Timing.days.filter(
        (day): day is number =>
          typeof day === 'number' && Number.isInteger(day),
      )
    : [1, 3, 7];
  const automationImages = emptyAutomationImages();
  let automationImageLoadError = Boolean(automationMediaResult.error);
  const configuredImages = automationMediaResult.data ?? [];
  const sourceMediaIds = configuredImages.flatMap((item) =>
    item.source_media_id ? [item.source_media_id] : [],
  );
  const savedFileIds = configuredImages.flatMap((item) =>
    item.saved_file_id ? [item.saved_file_id] : [],
  );
  type ProductMediaForSigning = Pick<
    Tables<'product_media'>,
    'id' | 'product_id' | 'storage_path'
  >;
  let productMedia: ProductMediaForSigning[] = [];
  if (sourceMediaIds.length > 0) {
    const { data, error } = await supabase
      .from('product_media')
      .select('id, product_id, storage_path')
      .in('id', sourceMediaIds);
    if (error) {
      automationImageLoadError = true;
    } else {
      productMedia = data ?? [];
    }
  }

  const productIds = [...new Set(productMedia.map((item) => item.product_id))];
  let products: Pick<
    Tables<'products'>,
    'id' | 'brand' | 'model' | 'version'
  >[] = [];
  if (productIds.length > 0) {
    const { data, error } = await supabase
      .from('products')
      .select('id, brand, model, version')
      .in('id', productIds);
    if (error) {
      automationImageLoadError = true;
    } else {
      products = data ?? [];
    }
  }

  let signedMediaUrls = new Map<string, string>();
  if (productMedia.length > 0) {
    try {
      signedMediaUrls = await getSignedMediaUrls(supabase, productMedia);
    } catch {
      automationImageLoadError = true;
    }
  }

  let savedFiles: SavedFilePickerItem[] = [];
  if (savedFileIds.length > 0) {
    try {
      savedFiles = await getSavedFilesPickerData();
    } catch {
      automationImageLoadError = true;
    }
  }

  const productMediaById = new Map(
    productMedia.map((item) => [item.id, item] as const),
  );
  const productsById = new Map(
    products.map((item) => [item.id, item] as const),
  );
  const savedFilesById = new Map(
    savedFiles
      .filter((item) => item.kind === 'file' && item.mime?.startsWith('image/'))
      .map((item) => [item.id, item] as const),
  );
  for (const item of configuredImages) {
    if (!isAutomationImageCode(item.code)) continue;
    if (item.source_media_id) {
      const media = productMediaById.get(item.source_media_id);
      if (!media) continue;
      const product = productsById.get(media.product_id);
      automationImages[item.code].push({
        id: media.id,
        kind: 'product_media',
        label: product
          ? [product.brand, product.model, product.version]
              .filter(Boolean)
              .join(' ')
          : ptBR.settings.automations.images.productImage,
        signedUrl: signedMediaUrls.get(media.id) ?? null,
      });
      continue;
    }
    if (!item.saved_file_id) continue;
    const file = savedFilesById.get(item.saved_file_id);
    if (!file) continue;
    automationImages[item.code].push({
      id: file.id,
      kind: 'saved_file',
      label: file.title,
      signedUrl: file.signed_url,
    });
  }
  const hasError =
    settingsResult.error ||
    automationResult.error ||
    storeResult.error ||
    automationMediaResult.error ||
    automationImageLoadError;

  return (
    <div className="w-full space-y-4">
      {hasError ? (
        <p
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
          role="alert"
        >
          {ptBR.settings.automations.loadError}
        </p>
      ) : null}
      <AutomationMessagesSettings
        automationImages={automationImages}
        canEditGlobal={user.permissions.includes('settings.edit')}
        canEditTemplates={user.permissions.includes('templates.edit')}
        globalEnabled={settingsResult.data?.automations_enabled ?? true}
        autoLostDays={settingsResult.data?.auto_lost_days ?? 7}
        m5={{
          enabled: m5?.enabled ?? false,
          template:
            m5?.template ??
            'Bom dia, {name}! Sua visita é hoje às {time} na {store_name}.',
          at: typeof m5Timing.at === 'string' ? m5Timing.at : '08:00',
        }}
        m7={{
          enabled: m7?.enabled ?? false,
          template:
            m7?.template ??
            'Oi, {name}! Obrigado pela visita ontem na {store_name}. Ficou alguma dúvida sobre a {model}? Posso te ajudar com mais alguma informação.',
          at: typeof m7Timing.at === 'string' ? m7Timing.at : '10:00',
        }}
        m8={{
          enabled: m8?.enabled ?? false,
          template:
            m8?.template ??
            'Oi, {name}! Sentimos sua falta hoje na {store_name}. Quer remarcar a visita? É só me dizer o melhor dia e horário.',
        }}
        m9={{
          enabled: m9?.enabled ?? false,
          template:
            m9?.template ??
            'Oi, {name}! Passando para saber se ficou alguma dúvida sobre a {model}. Se quiser, separo uma para você testar na loja. A gente atende de segunda a sábado.',
          days: m9Days.length === 3 ? m9Days : [1, 3, 7],
          aiWritten: m9?.ai_written ?? false,
        }}
        m10={{
          enabled: m10?.enabled ?? false,
          template: m10?.template ?? ptBR.settings.automations.m10Template,
          at: typeof m10Timing.at === 'string' ? m10Timing.at : '10:00',
        }}
        m11={{
          enabled: m11?.enabled ?? false,
          template: m11?.template ?? ptBR.settings.automations.m11Template,
        }}
        storeName={storeResult.data?.store_name ?? 'Zenthor EV'}
      />
    </div>
  );
}
