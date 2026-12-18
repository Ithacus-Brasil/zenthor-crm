import type { SubNavGroup } from '@/lib/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export const aiNavGroups: SubNavGroup[] = [
  {
    label: ptBR.aiSettings.navigation.behavior,
    items: [
      {
        href: '/ia/instrucoes',
        label: ptBR.aiSettings.navigation.instructions,
      },
      {
        href: '/ia/tom-de-voz',
        label: ptBR.aiSettings.navigation.tone,
      },
      {
        href: '/ia/regras',
        label: ptBR.aiSettings.navigation.rules,
      },
      {
        href: '/ia/qualificacao',
        label: ptBR.aiSettings.navigation.qualification,
      },
      {
        href: '/ia/passagem',
        label: ptBR.aiSettings.navigation.handoff,
      },
    ],
  },
  {
    label: ptBR.aiSettings.navigation.knowledge,
    items: [
      {
        href: '/ia/loja',
        label: ptBR.aiSettings.navigation.store,
      },
      {
        href: '/ia/pagamento',
        label: ptBR.aiSettings.navigation.payment,
      },
      {
        href: '/ia/perguntas-frequentes',
        label: ptBR.aiSettings.navigation.faqs,
      },
      {
        href: '/ia/cidades',
        label: ptBR.aiSettings.navigation.cities,
      },
    ],
  },
  {
    label: ptBR.aiSettings.navigation.messages,
    items: [
      {
        href: '/ajustes/mensagens-automaticas',
        label: ptBR.aiSettings.navigation.automations,
      },
    ],
  },
  {
    label: ptBR.aiSettings.navigation.followUp,
    items: [
      {
        href: '/ia/registros',
        label: ptBR.aiSettings.navigation.logs,
      },
    ],
  },
];
