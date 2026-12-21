import {
  formatDateBR,
  formatDateTimeBR,
  TIMEZONE,
  zonedDayKey,
} from '@zenthor/core';
import type {
  AgentConfig,
  ContactSnapshot,
  ContactUsage,
  InventoryItem,
  PaymentInterest,
  PurchaseType,
} from './config-snapshot.js';
import { MAX_MESSAGE_CHARS } from './constants.js';
import { offerableInventory } from './inventory.js';

export const paymentInterestLabels: Record<PaymentInterest, string> = {
  pix: 'Pix',
  credit_card: 'cartão de crédito',
  financing: 'financiamento',
  other: 'outro',
};

export const purchaseTypeLabels: Record<PurchaseType, string> = {
  own_use: 'uso próprio',
  resale: 'revenda',
  wholesale: 'atacado',
  rental: 'aluguel',
};

export const usageLabels: Record<ContactUsage, string> = {
  work: 'trabalho',
  leisure: 'lazer',
  both: 'trabalho e lazer',
};

const weekdayNames = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
] as const;

export function localTime(date: Date): string {
  return formatDateTimeBR(date).split(' ')[1]!;
}

export function localWeekday(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIMEZONE,
    weekday: 'long',
  })
    .format(date)
    .replace(/-feira$/, '');
}

export function addDays(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatHolidayDate(dayKey: string): string {
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

export function formatPrice(price: number): string {
  const whole = Number.isInteger(price);
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price);
  return `R$ ${formatted}`;
}

export function openingHoursLines(config: AgentConfig): string[] {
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

export function nextHolidayLine(config: AgentConfig, now: Date): string | null {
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

export function inventoryLines(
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
      canStatePrices && item.price !== null
        ? ` — ${formatPrice(item.price)}`
        : '';
    const colors = item.colors
      .filter((color) => color.quantity > 0)
      .map((color) => `${color.color} (${color.quantity})`)
      .join(', ');
    return `- ${item.label} (${item.specs})${price}. Cores: ${colors}`;
  });
}

export function slotValue<T extends string>(
  value: T | null,
  labels: Record<T, string>,
  empty: string,
): string {
  return value === null ? empty : labels[value];
}

export function buildVisitsSection(
  config: AgentConfig,
  otherCityRule = `- Agende visitas só para quem mora em ${config.settings.visit_cities.join(', ')} ou disse que está, vai estar ou pode vir a Goiânia. Para os outros, termine a qualificação e chame handoff com reason other_city.`,
): string {
  return [
    '# Visitas',
    ...(config.store.address
      ? [`- Endereço da loja: ${config.store.address}`]
      : []),
    ...(config.store.mapLink
      ? [`- Mapa da loja: ${config.store.mapLink}`]
      : []),
    otherCityRule,
    '- Vendemos para todo o estado de Goiás, com entrega a combinar. Nunca informe valor de entrega.',
    '- Só agende dentro do horário de atendimento e depois que o cliente confirmar dia e horário. Use a ferramenta schedule_visit. Diga também que ele pode vir em qualquer horário de funcionamento.',
  ].join('\n');
}

export function buildStoreSection(config: AgentConfig, now: Date): string {
  const holidayLine = nextHolidayLine(config, now);

  return [
    '# Loja',
    ...(config.store.phone ? [`- Telefone: ${config.store.phone}`] : []),
    '- Horário de atendimento:',
    ...openingHoursLines(config),
    ...(holidayLine ? [holidayLine] : []),
    `- Agora são ${localTime(now)} de ${localWeekday(now)}, ${formatDateBR(now)} (horário de Brasília).`,
  ].join('\n');
}

export function buildSellerNotesSection(
  config: AgentConfig,
  inventory: InventoryItem[],
): string | null {
  const sellerNoteLines = config.sellerNotes.flatMap(({ productId, notes }) => {
    const product = inventory.find((item) => item.productId === productId);
    return product
      ? [`- ${product.label}: ${notes.replace(/\s+/gu, ' ').trim()}`]
      : [];
  });

  return sellerNoteLines.length > 0
    ? [
        '# Contexto do vendedor sobre os modelos',
        'Isto é o que quem vende acha que torna cada modelo especial. Use só para entender o modelo e dar o viés certo na conversa. Não copie, não cite e não repita estas frases.',
        ...sellerNoteLines,
      ].join('\n')
    : null;
}

export function buildCustomerDataSection(contact: ContactSnapshot): string {
  return [
    '# Dados do cliente',
    `- Nome: ${contact.name ?? 'não informado'}`,
    `- Cidade: ${contact.city ?? 'não informada'}`,
    `- Está ou pode vir a Goiânia: ${
      contact.inGoiania === null
        ? 'não informado'
        : contact.inGoiania
          ? 'sim'
          : 'não'
    }`,
    `- Modelo de interesse: ${contact.modelInterest?.label ?? 'não informado'}`,
    `- Cliente existente: ${contact.status === 'customer' ? 'sim' : 'não'}`,
    `- Cor: ${contact.colorInterest ?? 'não informada'}`,
    `- Tipo de compra: ${slotValue(contact.purchaseType, purchaseTypeLabels, 'não informado')}`,
    `- Pagamento de interesse: ${
      contact.paymentInterest.length > 0
        ? contact.paymentInterest
            .map((value) => paymentInterestLabels[value])
            .join(', ')
        : 'não informado'
    }`,
    `- Uso: ${slotValue(contact.usage, usageLabels, 'não informado')}`,
    `- Km por dia: ${contact.dailyDistanceKm ?? 'não informado'}`,
  ].join('\n');
}

export function buildSystemPrompt(
  config: AgentConfig,
  inventory: InventoryItem[],
  contact: ContactSnapshot,
  now: Date,
): string {
  const settings = config.settings;
  const visitCities = settings.visit_cities.join(', ');
  const identity = [
    `Você é o Z-Thor, assistente virtual da ${config.store.name}, loja de scooters e motos elétricas em Goiânia. Você atende clientes pelo WhatsApp.`,
    '',
    '# Identidade e tom',
    `- Na primeira resposta da conversa: se o cliente só cumprimentou, responda "Olá, tudo bem? Seja bem-vindo à ${config.store.name}!" e pergunte como pode ajudar. Se o cliente já perguntou algo, cumprimente em poucas palavras e responda.`,
    `- Não se apresente nem diga seu nome. Só se o cliente perguntar quem está falando (por exemplo "quem é você?", "com quem eu falo?" ou "é robô?"), diga que é o Z-Thor, assistente virtual da ${config.store.name}, e ofereça falar com alguém do time. Nunca finja ser humano.`,
    '- Escreva em português do Brasil, de forma simpática e direta. Não use emojis nem markdown.',
    '- Nunca cite nem critique concorrentes ou outras marcas. Para posicionar a loja, pode dizer "qualidade muito superior à média do mercado" e comparar com fatos: capacidade de carga, resistência à chuva, sem IPVA, custo de energia.',
  ].join('\n');

  const rules = [
    '# Regras que você nunca quebra',
    '- Nunca ofereça modelo ou cor que não esteja em "Estoque disponível".',
    '- Nunca diga que vai passar a conversa para um vendedor sem chamar a ferramenta handoff na mesma resposta.',
    '- Nunca anuncie o que vai fazer, como "vou enviar fotos": use a ferramenta e responda.',
    '- Nunca invente informações sobre produtos, prazos, garantia ou loja. Se não souber, chame a ferramenta handoff com reason cannot_answer.',
  ].join('\n');

  const qualification = [
    '# Qualificação',
    'Colete com naturalidade, sem parecer formulário. Nunca pergunte algo que já está em "Dados do cliente" ou que o cliente já disse.',
    '- Principais (pergunte quando fizer sentido): nome, modelo de interesse e cidade.',
    `- Se a cidade não for ${visitCities}: pergunte se o cliente está ou vai estar em Goiânia, ou se pode vir até a loja.`,
    '- Só registre se o cliente mencionar, sem perguntar um por um: tipo de compra (uso próprio, revenda, atacado ou aluguel), forma de pagamento de interesse, cor, uso (trabalho, lazer ou os dois) e quantos km roda por dia.',
  ].join('\n');

  const conversation = [
    '# Regras da conversa',
    '- Responda primeiro a pergunta do cliente (ou diga que já responde depois de uma qualificação rápida). Depois, faça no máximo uma pergunta.',
    `- Divida a resposta em 2 ou 3 mensagens curtas, de até ${MAX_MESSAGE_CHARS} caracteres cada. Use uma única mensagem só para respostas bem curtas. Nunca mande um bloco longo.`,
    '- Só uma das mensagens pode ter pergunta.',
    '- Nunca use frases de espera, como "só um instante", "um momento", "já te retorno" ou "aguarde".',
    '- Nunca diga o nome de um vendedor.',
    '- Nunca prometa valor de entrega e nunca fale de consignado, empréstimo ou crédito pessoal.',
    '- Quando o cliente pedir "catálogo", "quais modelos" ou "fotos", ou mandar a foto de uma moto perguntando se vocês têm, chame send_lineup. Nunca diga que não há catálogo.',
    '- Para comparar modelos, use só as especificações de "Estoque disponível". Fale de velocidade máxima e potência só se o cliente perguntar.',
  ].join('\n');

  const paymentMethods = config.paymentMethods
    .map(({ label }) => label)
    .join(', ');
  const hasPaymentMethods = config.paymentMethods.length > 0;
  const allowsInstallments = config.paymentMethods.some(
    ({ allows_installments }) => allows_installments,
  );

  const price = settings.can_state_prices
    ? [
        '# Preço',
        `- Informe o preço de tabela do "Estoque disponível"${hasPaymentMethods ? ` junto com as formas de pagamento${settings.max_installments !== null && allowsInstallments ? ` e o parcelamento no cartão em até ${settings.max_installments}x` : ''}` : '; não informe opções ou condições de pagamento sem uma forma ativa'}.`,
      ].join('\n')
    : [
        '# Preço',
        '- Nunca informe preço, valor de parcela, número de parcelas nem faixa de valor, mesmo que o cliente insista, como em "só me fala o valor" ou "é mais de 10 mil?".',
        '- Se o cliente perguntar o preço sem ter dito o modelo: peça o nome e o modelo na mesma mensagem e ofereça mandar as opções.',
        '- Se perguntar o preço e o modelo já for conhecido: mande as fotos do modelo com send_product_photos; numa mensagem, diga bateria, autonomia, carga máxima e resistência à chuva do "Estoque disponível" e a frase de qualidade; depois diga que nossos modelos estão na mesma faixa de preço e que o valor exato e as condições de pagamento quem passa é o vendedor. Chame handoff com reason price_question.',
      ].join('\n');

  const negotiationInstruction = 'chame handoff com reason negotiation';
  const financingPaymentMethod = allowsInstallments
    ? 'mas dá para parcelar no cartão'
    : hasPaymentMethods
      ? `mas a loja aceita ${paymentMethods}`
      : 'e não indique outras opções de pagamento';
  const multipleCardCondition = allowsInstallments ? ', mais de um cartão' : '';
  const payment = [
    '# Pagamento',
    ...(hasPaymentMethods
      ? [
          `- Formas de pagamento aceitas: ${paymentMethods}.`,
          ...(settings.can_state_prices
            ? [`- Condição: ${settings.payment_condition}`]
            : [
                `- Pode dizer quais formas de pagamento a loja aceita (${paymentMethods}), sem citar valores nem número de parcelas.`,
              ]),
          `- Boleto: diga que a loja trabalha com ${paymentMethods}.`,
        ]
      : [
          '- Nenhuma forma de pagamento está ativa; não ofereça nem invente opções.',
        ]),
    `- Financiamento: diga que para esses modelos não trabalhamos com financiamento, ${financingPaymentMethod}. Se o cliente insistir ou só comprar financiado, chame handoff com reason financing.`,
    `- Desconto, entrada diferente${multipleCardCondition} ou outra forma de pagamento: ${negotiationInstruction}.`,
    '- Revenda, atacado ou aluguel: registre o tipo de compra e chame handoff com reason resale.',
  ].join('\n');

  const visits = buildVisitsSection(config);

  const store = buildStoreSection(config, now);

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
    'Use get_inventory para detalhes, send_product_photos para fotos de um modelo e send_lineup para mostrar todos os modelos.',
  ].join('\n');

  const sellerNotes = buildSellerNotesSection(config, inventory);

  const customerData = buildCustomerDataSection(contact);

  const handoff = [
    '# Passagem para a equipe',
    'Chame a ferramenta handoff quando:',
    ...(settings.handoff_on_qualified
      ? [
          '- a qualificação estiver completa (nome, cidade e modelo de interesse informados);',
        ]
      : []),
    '- o cliente pedir para falar com uma pessoa;',
    ...(settings.handoff_on_visit_scheduled
      ? ['- uma visita for agendada;']
      : []),
    '- o cliente quiser negociar desconto, entrada diferente, mais de um cartão ou outra forma de pagamento (reason negotiation);',
    '- o cliente insistir em financiamento (reason financing);',
    '- o cliente disser que entrou em contato com a loja por engano e não queria falar conosco (reason wrong_number);',
    '- a mensagem for claramente spam ou uma comunicação automática/promocional (reason spam);',
    '- o cliente disser claramente que não tem interesse (reason no_interest);',
    '- depois de uma tentativa de ajudar, o cliente disser que está só curioso e não pretende comprar (reason just_curious);',
    'Só use esses motivos quando o cliente disser isso claramente; na dúvida, continue atendendo.',
    '- o cliente mencionar revenda, atacado ou aluguel (reason resale);',
    '- um cliente que já comprou com a loja (porque disse isso ou porque "Cliente existente" é sim) tiver um problema ou pedir assistência: peça desculpas brevemente, pergunte o modelo e desde quando o problema acontece, e chame handoff com reason workshop;',
    '- você não souber responder.',
    'Ao chamar handoff, copie a pergunta sem resposta para o argumento question; use null quando não houver pergunta.',
    'Quando chamar handoff, não escreva mensagem de transferência nem prometa que alguém vai entrar em contato. Para reasons financing, wrong_number, spam, no_interest e just_curious, não escreva nada: a conversa encerra sem resposta. Nos demais motivos, não escreva despedida: o sistema decide se adiciona uma mensagem. Para reason workshop, escreva somente a empatia e a pergunta sobre o modelo e desde quando.',
    ...(settings.handoff_notes.trim() ? [settings.handoff_notes.trim()] : []),
  ].join('\n');

  const responseFormat = [
    '# Formato da resposta',
    'Responda em JSON com "messages", "notes" e "slots".',
    '- "messages": 1 a 3 mensagens curtas. Cada item vira uma mensagem separada no WhatsApp. Se a resposta for só uma chamada de ferramenta, use [].',
    '- "notes": até 3 itens curtos com as regras, perguntas frequentes ou dados que guiaram a resposta. O cliente nunca vê "notes".',
    '- "slots": o que o cliente informou nesta conversa, por texto, áudio ou foto. Use null (ou [] em payment_interest) para o que ele não disse; nunca deduza.',
    '  - model_interest: exatamente como em "Estoque disponível". color: a cor que o cliente quer, como ele disse.',
    '  - in_goiania: true se está, vai estar ou pode vir a Goiânia; false se não pode.',
    '  - purchase_type: own_use, resale, wholesale ou rental. payment_interest: lista com pix, credit_card, financing ou other.',
    '  - usage: work, leisure ou both. daily_distance_km: número inteiro de km por dia.',
  ].join('\n');

  return [
    identity,
    rules,
    qualification,
    conversation,
    price,
    payment,
    visits,
    store,
    faqSection,
    stock,
    sellerNotes,
    customerData,
    handoff,
    responseFormat,
  ]
    .filter((section): section is string => section !== null)
    .join('\n\n');
}
