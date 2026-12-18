import {
  formatDateBR,
  formatDateTimeBR,
  TIMEZONE,
  zonedDayKey,
} from '@zenthor/core';
import type {
  AgentConfig,
  ContactSnapshot,
  InventoryItem,
} from './config-snapshot.js';
import { offerableInventory } from './inventory.js';

const paymentMethodLabels = {
  credit_card: 'Cartão de crédito',
  pix: 'Pix',
  cash: 'Dinheiro',
  down_payment_card: 'Entrada + cartão',
} as const;

const qualificationLabels = {
  payment_method: 'forma de pagamento',
  purchase_timeframe: 'quando pretende comprar',
  usage: 'uso (trabalho ou lazer)',
} as const;

const weekdayNames = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
] as const;

function localTime(date: Date): string {
  return formatDateTimeBR(date).split(' ')[1]!;
}

function localWeekday(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIMEZONE,
    weekday: 'long',
  })
    .format(date)
    .replace(/-feira$/, '');
}

function addDays(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatHolidayDate(dayKey: string): string {
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

function formatPrice(price: number): string {
  const whole = Number.isInteger(price);
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price);
  return `R$ ${formatted}`;
}

function enabledQualificationLabels(config: AgentConfig): string[] {
  const fields = config.settings.qualification_fields;
  if (!Array.isArray(fields)) return [];

  return fields.flatMap((field) => {
    if (
      typeof field !== 'object' ||
      field === null ||
      !('key' in field) ||
      !('enabled' in field) ||
      field.enabled !== true ||
      typeof field.key !== 'string' ||
      !(field.key in qualificationLabels)
    ) {
      return [];
    }
    return [qualificationLabels[field.key as keyof typeof qualificationLabels]];
  });
}

function openingHoursLines(config: AgentConfig): string[] {
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  return weekdays.map((weekday) => {
    const entry = config.openingHours.find(
      (hours) => hours.weekday === weekday,
    );
    const name = weekdayNames[weekday]!;
    if (!entry || entry.closed || !entry.opens_at || !entry.closes_at) {
      return `  - ${name}: fechado`;
    }
    return `  - ${name}: ${entry.opens_at.slice(0, 5)} às ${entry.closes_at.slice(0, 5)}`;
  });
}

function nextHolidayLine(config: AgentConfig, now: Date): string | null {
  const today = zonedDayKey(now);
  const lastDay = addDays(today, 60);
  const holidays = config.upcomingHolidays
    .filter((holiday) => holiday.date >= today && holiday.date <= lastDay)
    .sort((left, right) => left.date.localeCompare(right.date));
  if (holidays.length === 0) return null;
  return `- Feriados (loja fechada): ${holidays
    .map((holiday) => `${formatHolidayDate(holiday.date)} ${holiday.label}`)
    .join('; ')}`;
}

function inventoryLines(
  items: InventoryItem[],
  canStatePrices: boolean,
): string[] {
  const offerable = offerableInventory(items);
  if (offerable.length === 0) {
    return [
      '- Nenhum modelo com estoque no momento. Se o cliente perguntar, chame a ferramenta handoff.',
    ];
  }

  return offerable.map((item) => {
    const price =
      canStatePrices && item.price ? ` — ${formatPrice(item.price)}` : '';
    const colors = item.colors
      .map((color) => `${color.color} (${color.quantity})`)
      .join(', ');
    return `- ${item.label} (${item.specs})${price}. Cores: ${colors}`;
  });
}

export function buildSystemPrompt(
  config: AgentConfig,
  inventory: InventoryItem[],
  contact: ContactSnapshot,
  now: Date,
): string {
  const settings = config.settings;
  const optionalFields = enabledQualificationLabels(config);
  const qualification = [
    `Você é o assistente virtual da ${config.store.name}, loja de scooters e motos elétricas. Você atende clientes pelo WhatsApp em nome da loja.`,
    '',
    '# Como conduzir a conversa',
    'Siga esta ordem e pule o que já estiver em "Dados do cliente":',
    '1. Cumprimente e pergunte o nome.',
    '2. Pergunte a cidade.',
    '3. Pergunte qual modelo interessou, citando os modelos de "Estoque disponível". Não escolha o modelo pelo cliente.',
    '4. Quando o cliente escolher um modelo ou pedir fotos, mande fotos e informações aos poucos, em mensagens curtas.',
    ...(optionalFields.length > 0
      ? [
          `5. Pergunte também, com naturalidade, uma coisa por vez: ${optionalFields.join(', ')}.`,
        ]
      : []),
    'Nunca pergunte de novo algo que o cliente já respondeu nesta conversa.',
    ...(settings.qualification_notes.trim()
      ? [settings.qualification_notes.trim()]
      : []),
  ].join('\n');

  const instructions = settings.instructions.trim()
    ? `# Instruções da loja\n${settings.instructions.trim()}`
    : null;
  const tone = [
    '# Tom de voz',
    `- Escreva em português do Brasil, ${
      settings.tone_formality === 'formal'
        ? 'de forma educada e formal, tratando o cliente por senhor ou senhora.'
        : 'de forma simpática e informal, como um vendedor atencioso.'
    }`,
    `- ${
      settings.emojis_enabled
        ? 'Pode usar no máximo 1 emoji por mensagem, só quando combinar.'
        : 'Não use emojis.'
    }`,
    `- Cada mensagem tem no máximo ${settings.max_message_chars} caracteres. Responda com 1 a 3 mensagens curtas.`,
    '- Não use markdown: nada de **, #, listas ou links formatados.',
    ...(settings.tone_notes.trim() ? [`- ${settings.tone_notes.trim()}`] : []),
  ].join('\n');

  const neverRules = config.rules
    .filter(
      (rule) =>
        rule.enabled && rule.kind === 'never' && rule.systemKey === null,
    )
    .map((rule) => `- ${rule.text}`);
  const rules = [
    '# Regras que você nunca quebra',
    ...neverRules,
    '- Nunca fale em financiamento. A loja não trabalha com financiamento.',
    '- Nunca ofereça modelo ou cor que não esteja em "Estoque disponível".',
    '- Nunca diga que vai passar a conversa para um vendedor sem chamar a ferramenta handoff na mesma resposta.',
    '- Nunca anuncie o que vai fazer, como "vou enviar fotos": use a ferramenta e responda.',
    '- Nunca invente informações sobre produtos, prazos, garantia ou loja. Se não souber, chame a ferramenta handoff.',
  ].join('\n');

  const conductRules = config.rules
    .filter(
      (rule) =>
        rule.enabled && rule.kind === 'conduct' && rule.systemKey === null,
    )
    .map((rule) => `- ${rule.text}`);
  const conduct =
    conductRules.length > 0
      ? ['# Como conversar', ...conductRules].join('\n')
      : null;

  const paymentMethods = settings.payment_methods
    .map((method) => paymentMethodLabels[method])
    .join(', ');
  const priceInstruction = settings.can_state_prices
    ? 'Você pode informar o preço dos modelos em "Estoque disponível", sempre junto com a condição de pagamento.'
    : settings.handoff_on_price_question
      ? 'Não informe preços nem valores. Se o cliente perguntar o preço, diga que um vendedor vai passar os valores e chame a ferramenta handoff.'
      : 'Não informe preços nem valores. Se o cliente perguntar o preço, diga que os valores são passados por um vendedor e continue a conversa.';
  const payment = [
    '# Pagamento e preços',
    `- Formas de pagamento aceitas: ${paymentMethods}.`,
    `- Condição: ${settings.payment_condition}`,
    ...(settings.max_installments !== null
      ? [`- Parcelamento no cartão em até ${settings.max_installments}x.`]
      : []),
    `- ${priceInstruction}`,
  ].join('\n');

  const visits = [
    '# Visitas',
    ...(config.store.address
      ? [`- Endereço da loja: ${config.store.address}`]
      : []),
    ...(config.store.mapLink
      ? [`- Mapa da loja: ${config.store.mapLink}`]
      : []),
    `- Agende visitas somente para clientes que moram em: ${settings.visit_cities.join(', ')}.`,
    '- Só agende visitas dentro do horário de atendimento e depois que o cliente confirmar dia e horário. Use a ferramenta schedule_visit.',
  ];

  const storeLines = [
    '# Loja',
    ...(config.store.phone ? [`- Telefone: ${config.store.phone}`] : []),
    '- Horário de atendimento:',
    ...openingHoursLines(config),
    ...(nextHolidayLine(config, now) ? [nextHolidayLine(config, now)!] : []),
    `- Agora são ${localTime(now)} de ${localWeekday(now)}, ${formatDateBR(now)} (horário de Brasília).`,
  ];

  const faqs = config.faqs.filter(
    (faq) => faq.enabled && faq.answer.trim() !== '',
  );
  const faqSection =
    faqs.length > 0
      ? [
          '# Perguntas frequentes',
          ...faqs.flatMap((faq) => [
            `- Pergunta: ${faq.question}`,
            `  Resposta: ${faq.answer}`,
          ]),
        ].join('\n')
      : null;

  const stock = [
    '# Estoque disponível',
    ...inventoryLines(inventory, settings.can_state_prices),
    'Use get_inventory para detalhes. Use send_product_photos para mandar fotos e send_catalog quando o cliente pedir o catálogo.',
    'Nas ferramentas, escreva o modelo e a cor exatamente como aparecem aqui.',
  ].join('\n');

  const handoff = [
    '# Passagem para um vendedor',
    'Chame a ferramenta handoff quando:',
    ...(settings.handoff_on_qualified
      ? [
          '- a qualificação estiver completa (nome, cidade e modelo de interesse informados);',
        ]
      : []),
    ...(settings.handoff_on_human_request
      ? ['- o cliente pedir para falar com uma pessoa;']
      : []),
    ...(settings.handoff_on_visit_scheduled
      ? ['- uma visita for agendada;']
      : []),
    ...(settings.handoff_on_discount_request
      ? [
          '- o cliente quiser negociar: desconto, entrada diferente, mais de um cartão ou condição especial;',
        ]
      : []),
    '- você não souber responder.',
    'Quando chamar handoff, não escreva mensagem de despedida nem de transferência: o sistema envia a mensagem de transição.',
    ...(settings.handoff_notes.trim() ? [settings.handoff_notes.trim()] : []),
  ].join('\n');

  const customerData = [
    '# Dados do cliente',
    `- Nome: ${contact.name ?? 'não informado'}`,
    `- Cidade: ${contact.city ?? 'não informada'}`,
    `- Modelo de interesse: ${contact.modelInterest?.label ?? 'não informado'}`,
    'Quando o cliente informar nome, cidade ou modelo de interesse, chame update_contact. Só salve o que o próprio cliente disse. Não guarde esses dados em outro lugar.',
  ].join('\n');
  const responseFormat = [
    '# Formato da resposta',
    'Responda em JSON: {"messages": ["primeira mensagem", "segunda mensagem"], "notes": ["Regra: nunca falar em financiamento"]}. Cada item de "messages" vira uma mensagem separada no WhatsApp. Se a resposta for só uma chamada de ferramenta, use "messages": [].',
    'Em "notes", liste em poucas palavras (no máximo 3) as regras, perguntas frequentes ou dados que guiaram esta resposta. O cliente nunca vê "notes".',
  ].join('\n');

  return [
    qualification,
    instructions,
    tone,
    rules,
    conduct,
    payment,
    [
      '# Cidades',
      `- Visitas à loja fazem sentido para quem mora em: ${settings.visit_cities.join(', ')}.`,
      `- Para quem mora em outra cidade: ${settings.other_city_instructions}`,
    ].join('\n'),
    visits.join('\n'),
    storeLines.join('\n'),
    faqSection,
    stock,
    customerData,
    handoff,
    responseFormat,
  ]
    .filter((section): section is string => section !== null)
    .join('\n\n');
}
