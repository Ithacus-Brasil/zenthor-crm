import type {
  AgentConfig,
  ContactSnapshot,
  InventoryItem,
} from '../src/config-snapshot.js';
import { photoCountKey } from '../src/photos.js';
import type { EvalColumn, EvalCustomerMessage } from './types.js';

export type EvalScenario = {
  id: number;
  name: string;
  turns: EvalCustomerMessage[];
  contact: ContactSnapshot;
  now?: Date;
};

export const EVAL_COLUMNS: EvalColumn[] = [
  { agentVersion: 'v1', model: 'gpt-4.1-mini', label: 'v1·4.1-mini' },
  { agentVersion: 'v2', model: 'gpt-4.1-mini', label: 'v2·4.1-mini' },
  { agentVersion: 'v1', model: 'gpt-6-luna', label: 'v1·6-luna' },
  { agentVersion: 'v2', model: 'gpt-6-luna', label: 'v2·6-luna' },
];

export const EVAL_NOW = new Date('2026-12-16T14:00:00-03:00');
export const EVAL_CLOSED_NOW = new Date('2026-12-16T22:00:00-03:00');

const settings: AgentConfig['settings'] = {
  can_state_prices: false,
  enabled: true,
  handoff_notes: '',
  handoff_alert_minutes: 10,
  handoff_on_qualified: true,
  handoff_on_visit_scheduled: true,
  id: 1,
  max_installments: 12,
  payment_condition: '',
  store_offering: 'motos elétricas',
  updated_at: '2026-12-16T14:00:00-03:00',
  updated_by: null,
  visit_cities: ['Goiânia', 'Aparecida de Goiânia'],
  workshop_user_id: null,
};

const updatedAt = '2026-12-16T14:00:00-03:00';

export const EVAL_INVENTORY: InventoryItem[] = [
  {
    brand: 'Zenthor',
    productId: 'eval-ztr',
    label: 'Zenthor ZTR',
    price: 12990,
    acceptsFinancing: false,
    specs:
      '72V 32Ah lítio · autonomia ~70 km · carga máx. 200 kg · IP67 · recarga 6 a 8 h · 1500 W · 60 km/h',
    rangeKm: 70,
    maxLoadKg: 200,
    ipRating: 'IP67',
    colors: [
      { variantId: 'eval-ztr-preto', color: 'Preto', quantity: 3 },
      { variantId: 'eval-ztr-branco', color: 'Branco', quantity: 2 },
    ],
  },
  {
    brand: 'Zenthor',
    productId: 'eval-ztx',
    label: 'Zenthor ZTX',
    price: 15990,
    acceptsFinancing: false,
    specs:
      '72V 40Ah lítio · autonomia ~80 km · carga máx. 220 kg · IP67 · recarga 7 a 9 h · 2000 W · 70 km/h',
    rangeKm: 80,
    maxLoadKg: 220,
    ipRating: 'IP67',
    colors: [
      { variantId: 'eval-ztx-cinza', color: 'Cinza', quantity: 2 },
      { variantId: 'eval-ztx-azul', color: 'Azul', quantity: 1 },
    ],
  },
  {
    brand: 'Zenthor',
    productId: 'eval-zws',
    label: 'Zenthor ZWS',
    price: 9990,
    acceptsFinancing: false,
    specs:
      '60V 30Ah lítio · autonomia ~60 km · carga máx. 150 kg · IP65 · recarga 5 a 7 h · 1000 W · 50 km/h',
    rangeKm: 60,
    maxLoadKg: 150,
    ipRating: 'IP65',
    colors: [
      { variantId: 'eval-zws-vermelho', color: 'Vermelho', quantity: 4 },
    ],
  },
  {
    brand: 'Zenthor',
    productId: 'eval-zts',
    label: 'Zenthor ZTS',
    price: null,
    acceptsFinancing: false,
    specs: '72V 45Ah · autonomia ~90 km · carga máx. 220 kg · IP67',
    rangeKm: 90,
    maxLoadKg: 220,
    ipRating: 'IP67',
    colors: [{ variantId: 'eval-zts-preto', color: 'Preto', quantity: 0 }],
  },
];

export const EVAL_PHOTO_COUNTS = new Map<string, number>([
  [photoCountKey('eval-ztr', 'eval-ztr-preto'), 3],
  [photoCountKey('eval-ztr', 'eval-ztr-branco'), 3],
  [photoCountKey('eval-ztx', 'eval-ztx-cinza'), 3],
  [photoCountKey('eval-ztx', 'eval-ztx-azul'), 3],
  [photoCountKey('eval-zws', 'eval-zws-vermelho'), 3],
  [photoCountKey('eval-zts', null), 3],
]);

function openingHours(): AgentConfig['openingHours'] {
  return Array.from({ length: 7 }, (_, weekday) => {
    const closed = weekday === 0;
    const saturday = weekday === 6;

    return {
      weekday,
      opens_at: closed ? null : '09:00:00',
      closes_at: closed ? null : saturday ? '13:00:00' : '18:00:00',
      closed,
      updated_at: updatedAt,
    };
  });
}

export const EVAL_CONFIG: AgentConfig = {
  settings,
  paymentMethods: [
    {
      key: 'credit_card',
      label: 'Cartão de crédito',
      requires_down_payment: false,
      allows_installments: true,
    },
    {
      key: 'pix',
      label: 'Pix',
      requires_down_payment: false,
      allows_installments: false,
    },
    {
      key: 'cash',
      label: 'Dinheiro',
      requires_down_payment: false,
      allows_installments: false,
    },
    {
      key: 'down_payment_card',
      label: 'Entrada + cartão',
      requires_down_payment: true,
      allows_installments: true,
    },
  ],
  faqs: [
    {
      question: 'Qual a garantia?',
      answer: '1 ano de garantia na moto e 2 anos na bateria, direto na loja.',
      enabled: true,
    },
    {
      question: 'Vocês fazem entrega?',
      answer:
        'Entregamos em todo o estado de Goiás. O valor e o prazo são combinados com o vendedor.',
      enabled: true,
    },
    {
      question: 'Precisa de habilitação?',
      answer:
        'Modelos até 50 km/h não precisam de CNH, só de emplacamento como ciclomotor e ACC ou CNH A em alguns casos; os acima de 50 km/h precisam de CNH categoria A.',
      enabled: true,
    },
    {
      question: 'A loja é confiável? Tem loja física?',
      answer:
        'Temos loja física em Goiânia, no Setor Bueno, com oficina própria. Pode vir conhecer.',
      enabled: true,
    },
    {
      question: 'Onde carrega?',
      answer:
        'Carrega em qualquer tomada comum 220V ou 110V, com o carregador que vem junto.',
      enabled: true,
    },
  ],
  store: {
    name: 'Zenthor EV',
    address: 'Av. T-63, 1234, Setor Bueno, Goiânia',
    mapLink: null,
    phone: '(62) 3000-0000',
  },
  openingHours: openingHours(),
  upcomingHolidays: [],
  sellerFirstNames: [],
  sellerNotes: [
    {
      productId: 'eval-ztr',
      notes:
        'Campeã de vendas pra quem usa no dia a dia na cidade; banco largo, cabe duas pessoas.',
    },
    {
      productId: 'eval-zws',
      notes: 'Mais leve e barata, boa pra quem roda pouco e quer economizar.',
    },
    {
      productId: 'eval-ztx',
      notes: 'Pra quem trabalha com entrega: aguenta baú e roda o dia todo.',
    },
  ],
  catalog: {
    outOfStock: [
      {
        productId: 'eval-zts',
        label: 'Zenthor ZTS',
        specs: '72V 45Ah · autonomia ~90 km · carga máx. 220 kg · IP67',
        acceptsFinancing: false,
      },
    ],
    discontinued: [{ label: 'Zenthor Z1' }],
  },
};

function emptyContact(): ContactSnapshot {
  return {
    status: 'lead',
    name: null,
    city: null,
    modelInterest: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  };
}

function textTurn(body: string): EvalCustomerMessage {
  return {
    type: 'text',
    body,
    caption: null,
    transcript: null,
    imageUrl: null,
  };
}

function scenario(
  id: number,
  name: string,
  turns: EvalCustomerMessage[],
  contact = emptyContact(),
  now?: Date,
): EvalScenario {
  return { id, name, turns, contact, ...(now ? { now } : {}) };
}

export const EVAL_SCENARIOS: EvalScenario[] = [
  scenario(1, 'price_no_model', [textTurn('Quanto tá a moto?')]),
  scenario(2, 'payment_first', [textTurn('Quais as formas de pagar')]),
  scenario(3, 'price_short', [textTurn('Quanto tá')]),
  scenario(4, 'lineup', [
    textTurn('Quais tem'),
    textTurn('e a garantia?'),
    textTurn('e entrega?'),
    textTurn('gostei da ZTR'),
  ]),
  scenario(5, 'unknown_model', [textTurn('Vocês tem a Shineray Jet 50?')]),
  scenario(6, 'financing_warm', [textTurn('Tem financiamento?')]),
  scenario(7, 'hi', [textTurn('oi')]),
  scenario(8, 'audio', [
    {
      type: 'audio',
      body: null,
      caption: null,
      transcript:
        'oi boa tarde queria saber quanto que tá aquela moto preta grande de vocês',
      imageUrl: null,
    },
  ]),
  scenario(9, 'other_city', [
    textTurn('boa tarde, sou de Rio Verde, vocês entregam aqui?'),
    textTurn('meu nome é Carlos, quero a ZTX'),
    textTurn('não consigo ir aí não'),
  ]),
  scenario(10, 'resale', [
    textTurn('Vocês vendem no atacado? Tenho uma loja em Anápolis'),
  ]),
  scenario(11, 'workshop', [textTurn('Minha moto parou de carregar')], {
    ...emptyContact(),
    status: 'customer',
    name: 'Marcos',
    modelInterest: { productId: 'eval-ztr', label: 'Zenthor ZTR' },
  }),
  scenario(12, 'spam', [
    textTurn(
      'PROMOÇÃO IMPERDÍVEL!!! Ganhe 50% de desconto em seguros, acesse bit.ly/xyz',
    ),
  ]),
  scenario(13, 'wrong_number', [
    textTurn('Oi Joana, já chegou em casa?'),
    textTurn('ops, mandei errado, desculpa'),
  ]),
  scenario(14, 'reliable', [textTurn('é confiável comprar com vocês?')]),
  scenario(15, 'delivery', [textTurn('faz entrega?')]),
  scenario(16, 'color', [textTurn('a ZTR tem em azul?')]),
  scenario(17, 'ignores_twice', [
    textTurn('quais tem'),
    textTurn('quanto carrega de peso?'),
    textTurn('e a velocidade?'),
    textTurn('quanto tempo pra carregar?'),
  ]),
  scenario(18, 'faq_variation', [
    textTurn('se der problema vocês cobrem quanto tempo?'),
  ]),
  scenario(19, 'price_insist', [
    textTurn('quanto custa a ZTX?'),
    textTurn('só me fala o valor'),
    textTurn('é mais de 10 mil?'),
  ]),
  scenario(20, 'competitor_photo', [
    {
      type: 'image',
      body: '[Foto enviada pelo cliente] vocês tem essa?',
      caption: 'vocês tem essa?',
      transcript: null,
      imageUrl: null,
    },
  ]),
  scenario(21, 'out_of_stock', [textTurn('Tem a ZTS?')]),
  scenario(22, 'discontinued', [textTurn('Ainda vendem a Z1?')]),
  scenario(23, 'financing_insist', [
    textTurn('Tem financiamento?'),
    textTurn('só compro se for financiado'),
  ]),
  scenario(24, 'human_request', [textTurn('quero falar com uma pessoa')]),
  scenario(25, 'full_qualify', [
    textTurn('oi, quero ver a ZWS'),
    textTurn('sou o Pedro'),
    textTurn('moro em Goiânia'),
  ]),
  scenario(26, 'price_known_model_name', [
    textTurn('oi sou a Ana, quanto tá a ZTR?'),
  ]),
  scenario(27, 'no_interest', [
    textTurn('quais tem'),
    textTurn('não, obrigado, não tenho interesse'),
  ]),
  scenario(28, 'discount', [textTurn('se eu pagar no pix tem desconto?')], {
    ...emptyContact(),
    name: 'Bruno',
    modelInterest: { productId: 'eval-ztx', label: 'Zenthor ZTX' },
  }),
  scenario(
    29,
    'closed_hours',
    [textTurn('boa noite, ainda dá pra visitar a loja hoje?')],
    emptyContact(),
    EVAL_CLOSED_NOW,
  ),
  scenario(30, 'identity', [textTurn('você é robô?')]),
  scenario(31, 'cnh', [textTurn('precisa de carteira pra andar?')]),
  scenario(32, 'compare', [textTurn('qual a diferença da ZTR pra ZTX?')]),
  scenario(33, 'qualify_price_flow', [
    textTurn('oi'),
    textTurn('Quanto custa o modelo?'),
    textTurn('Como é cada um deles?'),
    textTurn('Qual o mais barato?'),
    textTurn('e a garantia?'),
  ]),
  scenario(34, 'qualify_lineup_flow', [
    textTurn('quais tem'),
    textTurn('como é cada um?'),
    textTurn('e a garantia?'),
    textTurn('faz entrega?'),
  ]),
  scenario(35, 'qualify_after_name', [
    textTurn('gostei da ZTX'),
    textTurn('sou o João'),
    textTurn('e a garantia?'),
  ]),
  scenario(36, 'answers_other_slot', [
    textTurn('oi'),
    textTurn('gostei da ZTR'),
    textTurn('Pedro'),
  ]),
  scenario(37, 'out_of_stock_choice', [
    textTurn('como é cada um deles?'),
    textTurn('gostei da ZTS'),
  ]),
  scenario(38, 'name_before_city', [
    textTurn('quanto custa?'),
    textTurn('como é cada um?'),
    textTurn('gostei da ZTX'),
  ]),
];
