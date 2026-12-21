'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Box,
  CalendarDays,
  CheckCheck,
  Inbox,
  KeyRound,
  LogOut,
  MessageCircle,
  Plus,
  SearchX,
  SquareKanban,
  Users,
} from 'lucide-react';
import { FormFooter } from '@/components/app/form-footer';
import { PageContainer } from '@/components/app/page-container';
import { PageHeader } from '@/components/app/page-header';
import { UnsavedChangesDialog } from '@/components/app/unsaved-changes-guard';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { BrandSymbol } from '@/components/app/brand-symbol';
import { SidebarItem } from '@/components/app/sidebar-item';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DemoBadge } from '@/components/ui/demo-badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { ConversationRow } from '@/components/ui/conversation-row';
import { FilterChip } from '@/components/ui/filter-chip';
import { CurrencyInput } from '@/components/ui/currency-input';
import { ContactsLoadingSkeleton } from '@/components/contacts/contacts-loading';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, FormGrid } from '@/components/ui/field';
import { ForceState } from '@/components/dev/force-state';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { KpiCard } from '@/components/ui/kpi-card';
import { LeadCard } from '@/components/ui/lead-card';
import { InfoStrip, Modal } from '@/components/ui/modal';
import { RadioCard } from '@/components/ui/radio-card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  CardSkeleton,
  Skeleton,
  TableSkeleton,
} from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TablePagination } from '@/components/ui/table-pagination';
import { StatusBadge } from '@/components/ui/status-badge';
import { Tag } from '@/components/ui/tag';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip } from '@/components/ui/tooltip';
import { Toggle } from '@/components/ui/toggle';
import { TemporaryPasswordRevealModal } from '@/components/settings/temporary-password-reveal-modal';
import { WhatsappConnection } from '@/components/settings/whatsapp-connection';
import { cn } from '@/lib/utils';
import { notify } from '@/lib/notify';
import { ptBR } from '@/lib/i18n/pt-BR';

type GallerySectionProps = {
  children: ReactNode;
  id: string;
  title: string;
};

function GallerySection({ children, id, title }: GallerySectionProps) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 className="text-section-title" id={id}>
        {title}
      </h2>
      {children}
    </section>
  );
}

type StateCardProps = {
  children: ReactNode;
  label: string;
};

function StateCard({ children, label }: StateCardProps) {
  return (
    <article className="min-w-0 space-y-2 rounded-card border border-fio bg-branco p-3">
      <h4 className="text-label">{label}</h4>
      {children}
    </article>
  );
}

const buttonVariants = [
  { label: 'Primary', value: 'primary' },
  { label: 'Secondary', value: 'secondary' },
  { label: 'Ghost', value: 'ghost' },
  { label: 'Destructive', value: 'destructive' },
  { label: 'Destructive solid', value: 'destructive-solid' },
  { label: 'Link', value: 'link' },
] as const;

const buttonSizes = [
  { label: 'Small', value: 'sm' },
  { label: 'Medium', value: 'md' },
  { label: 'Large', value: 'lg' },
] as const;

const buttonStates = [
  { label: 'Default', value: 'default' },
  { label: 'Hover', value: 'hover' },
  { label: 'Active', value: 'active' },
  { label: 'Focus-visible', value: 'focus-visible' },
  { label: 'Disabled', value: 'disabled' },
  { label: 'Loading', value: 'loading' },
] as const;

const buttonLabelOnlyStates = [
  { label: 'Default', value: 'default' },
  { label: 'Loading', value: 'loading' },
] as const;

function ButtonGallery() {
  return (
    <GallerySection id="gallery-button" title="Button · §1.3">
      <div className="space-y-4">
        {buttonVariants.map((variant) => (
          <article
            className="space-y-4 rounded-card border border-fio bg-branco p-4"
            key={variant.value}
          >
            <h3 className="text-label">{variant.label}</h3>
            <div className="space-y-4">
              {buttonSizes.map((size) => (
                <div className="space-y-2" key={size.value}>
                  <h4 className="text-meta">{size.label}</h4>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                    {buttonStates.map((state) => {
                      const isLoading = state.value === 'loading';
                      const control = (
                        <Button
                          disabled={state.value === 'disabled'}
                          iconLeft={Plus}
                          loading={isLoading}
                          size={size.value}
                          variant={variant.value}
                        >
                          {variant.value === 'link' ? 'Ver detalhes' : 'Salvar'}
                        </Button>
                      );
                      const forcedControl =
                        state.value === 'hover' || state.value === 'active' ? (
                          <ForceState state={state.value}>{control}</ForceState>
                        ) : state.value === 'focus-visible' ? (
                          <ForceState state="focus">{control}</ForceState>
                        ) : (
                          control
                        );

                      return (
                        <StateCard key={state.value} label={state.label}>
                          {forcedControl}
                        </StateCard>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <h4 className="text-meta">No icon</h4>
              <div className="grid grid-cols-2 gap-2">
                {buttonLabelOnlyStates.map((state) => (
                  <StateCard key={state.value} label={state.label}>
                    <Button
                      loading={state.value === 'loading'}
                      variant={variant.value}
                    >
                      {variant.value === 'link' ? 'Ver detalhes' : 'Salvar'}
                    </Button>
                  </StateCard>
                ))}
              </div>
            </div>
          </article>
        ))}
        <article className="space-y-4 rounded-card border border-fio bg-branco p-4">
          <h3 className="text-label">Icon-only · Tooltip</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {buttonSizes.map((size) => (
              <StateCard key={size.value} label={size.label}>
                <Button
                  aria-label={`Adicionar · ${size.label}`}
                  iconOnly={Plus}
                  size={size.value}
                  variant="secondary"
                />
              </StateCard>
            ))}
          </div>
        </article>
      </div>
    </GallerySection>
  );
}

function InputGallery() {
  const states = [
    {
      label: 'Default',
      control: <Input aria-label="Input padrão" defaultValue="Camila Rocha" />,
    },
    {
      label: 'Placeholder',
      control: <Input aria-label="Input com placeholder" placeholder="Nome" />,
    },
    {
      label: 'Hover',
      control: (
        <ForceState state="hover">
          <Input aria-label="Input em hover" placeholder="Nome" />
        </ForceState>
      ),
    },
    {
      label: 'Focus',
      control: (
        <ForceState state="focus">
          <Input aria-label="Input em foco" placeholder="Nome" />
        </ForceState>
      ),
    },
    {
      label: 'Disabled',
      control: (
        <Input
          aria-label="Input desabilitado"
          defaultValue="Indisponível"
          disabled
        />
      ),
    },
    {
      label: 'Read-only',
      control: (
        <Input
          aria-label="Input somente leitura"
          defaultValue="Somente leitura"
          readOnly
        />
      ),
    },
    {
      label: 'Error',
      control: (
        <Input
          aria-invalid="true"
          aria-label="Input com erro"
          defaultValue="Valor inválido"
        />
      ),
    },
  ];

  return (
    <GallerySection id="gallery-input" title="Input · §1.4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {states.map(({ control, label }) => (
          <StateCard key={label} label={label}>
            {control}
          </StateCard>
        ))}
      </div>
    </GallerySection>
  );
}

function FieldGallery() {
  const [price, setPrice] = useState('1250,00');

  return (
    <GallerySection id="gallery-field" title="Field / FormGrid · §1.4">
      <div className="rounded-card border border-fio bg-branco p-4">
        <FormGrid>
          <Field
            helper="Use o nome completo do contato."
            label="Nome da cliente"
            required
          >
            <Input placeholder="Nome e sobrenome" />
          </Field>
          <Field error="Informe um e-mail válido." label="E-mail" required>
            <Input defaultValue="maria@exemplo" />
          </Field>
          <Field helper="Código do país e DDD." label="Telefone">
            <Input placeholder="11 99999-9999" prefix="+55" suffix="BR" />
          </Field>
          <Field helper="Informe o preço de venda." label="Preço" required>
            <CurrencyInput onValueChange={setPrice} value={price} />
          </Field>
        </FormGrid>
      </div>
    </GallerySection>
  );
}

function LoginGallery() {
  return (
    <GallerySection id="gallery-login" title="Login · §2.1">
      <div className="max-w-3xl rounded-card border border-fio bg-branco p-4">
        <div className="mb-4 max-w-xl">
          <Field label="E-mail" required>
            <Input defaultValue="ana@example.test" type="email" />
          </Field>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <StateCard label="Senha oculta">
            <Field label="Senha" required>
              <PasswordInput
                defaultValue="SenhaExemplo123"
                id="gallery-password-hidden"
              />
            </Field>
          </StateCard>
          <StateCard label="Senha visível">
            <Field label="Senha" required>
              <PasswordInput
                defaultValue="SenhaExemplo123"
                id="gallery-password-visible"
                initiallyVisible
              />
            </Field>
          </StateCard>
        </div>
      </div>
    </GallerySection>
  );
}

const userMenuGalleryNotifications = [
  {
    body: 'Paulo está pronto para atendimento.',
    title: 'Novo lead encaminhado',
    time: 'há 2 min',
  },
  {
    body: 'A revisão do estoque está agendada para amanhã.',
    title: 'Lembrete de tarefa',
    time: 'há 18 min',
  },
];

function UserMenuGallery() {
  return (
    <GallerySection id="gallery-user-menu" title="Menu do usuário · §2.6">
      <div
        aria-label="Menu do usuário"
        className="w-gallery-panel max-w-full overflow-hidden rounded-card border border-fio bg-branco shadow-floating"
        role="menu"
      >
        <div className="border-b border-fio px-4 py-3">
          <p className="text-body font-semibold text-marinho">Ana Costa</p>
          <p
            className="truncate text-meta text-texto2"
            title="ana@example.test"
          >
            ana@example.test
          </p>
          <p className="text-meta text-texto2">Vendedora</p>
        </div>
        <section
          aria-label="Notificações"
          className="border-b border-fio px-2 py-3"
        >
          <div className="flex items-center justify-between gap-3 px-2 pb-2">
            <h3 className="text-body font-semibold text-marinho">
              Notificações
            </h3>
            <span className="rounded-full bg-fundo px-2 py-0.5 text-meta font-medium text-texto2">
              2
            </span>
          </div>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {userMenuGalleryNotifications.map((notification) => (
              <li key={notification.title}>
                <button
                  className="flex w-full items-start gap-3 rounded-control px-2 py-2 text-left hover:bg-fundo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                  role="menuitem"
                  type="button"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold text-marinho">
                      {notification.title}
                    </span>
                    <span className="mt-0.5 block line-clamp-2 text-meta text-texto2">
                      {notification.body}
                    </span>
                    <span className="mt-1 block text-meta text-texto2">
                      {notification.time}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-1.5 size-2 shrink-0 rounded-full bg-alerta"
                  />
                </button>
              </li>
            ))}
          </ul>
          <Button
            className="mt-2 h-9 w-full justify-start px-2 text-body"
            iconLeft={CheckCheck}
            role="menuitem"
            type="button"
            variant="ghost"
          >
            Marcar todas como lidas
          </Button>
        </section>
        <div className="p-2">
          <Button
            className="h-9 w-full justify-start px-2 text-body"
            iconLeft={KeyRound}
            role="menuitem"
            type="button"
            variant="ghost"
          >
            Alterar senha
          </Button>
          <div
            aria-orientation="horizontal"
            className="my-1 border-t border-fio"
            role="separator"
          />
          <Button
            className="h-9 w-full justify-start px-2 text-body"
            iconLeft={LogOut}
            role="menuitem"
            type="button"
            variant="ghost"
          >
            Sair
          </Button>
        </div>
      </div>
    </GallerySection>
  );
}

function SelectSample({ state }: { state: string }) {
  const isError = state === 'Error';
  const isPlaceholder = state === 'Placeholder';
  const select = (
    <Select
      defaultValue={isPlaceholder ? undefined : 'urbana'}
      disabled={state === 'Disabled'}
    >
      <SelectTrigger aria-invalid={isError} aria-label={`Select ${state}`}>
        <SelectValue placeholder="Selecione um modelo" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="urbana">Urbana</SelectItem>
        <SelectItem value="dobravel">Dobrável</SelectItem>
      </SelectContent>
    </Select>
  );

  if (state === 'Hover') {
    return <ForceState state="hover">{select}</ForceState>;
  }
  if (state === 'Focus') {
    return <ForceState state="focus">{select}</ForceState>;
  }
  return select;
}

function SelectGallery() {
  const states = [
    'Default',
    'Placeholder',
    'Hover',
    'Focus',
    'Disabled',
    'Error',
  ];

  return (
    <GallerySection id="gallery-select" title="Select · §1.4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {states.map((state) => (
          <StateCard key={state} label={state}>
            <SelectSample state={state} />
          </StateCard>
        ))}
      </div>
    </GallerySection>
  );
}

function TextareaGallery() {
  const states = [
    {
      label: 'Default',
      control: (
        <Textarea
          aria-label="Textarea padrão"
          defaultValue="Converse com a cliente para entender o que ela procura."
        />
      ),
    },
    {
      label: 'Placeholder',
      control: (
        <Textarea
          aria-label="Textarea com placeholder"
          placeholder="Escreva uma observação"
        />
      ),
    },
    {
      label: 'Hover',
      control: (
        <ForceState state="hover">
          <Textarea aria-label="Textarea em hover" placeholder="Observação" />
        </ForceState>
      ),
    },
    {
      label: 'Focus',
      control: (
        <ForceState state="focus">
          <Textarea aria-label="Textarea em foco" placeholder="Observação" />
        </ForceState>
      ),
    },
    {
      label: 'Disabled',
      control: (
        <Textarea
          aria-label="Textarea desabilitada"
          defaultValue="Indisponível"
          disabled
        />
      ),
    },
    {
      label: 'Read-only',
      control: (
        <Textarea
          aria-label="Textarea somente leitura"
          defaultValue="Este conteúdo não pode ser alterado."
          readOnly
        />
      ),
    },
    {
      label: 'Error',
      control: (
        <Textarea
          aria-invalid="true"
          aria-label="Textarea com erro"
          defaultValue="Valor inválido"
        />
      ),
    },
  ];

  return (
    <GallerySection id="gallery-textarea" title="Textarea · §1.4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {states.map(({ control, label }) => (
          <StateCard key={label} label={label}>
            {control}
          </StateCard>
        ))}
      </div>
    </GallerySection>
  );
}

function CheckboxGallery() {
  return (
    <GallerySection id="gallery-checkbox" title="Checkbox · §1.4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StateCard label="Unchecked">
          <Checkbox aria-label="Checkbox desmarcado" />
        </StateCard>
        <StateCard label="Checked">
          <Checkbox aria-label="Checkbox marcado" defaultChecked />
        </StateCard>
        <StateCard label="Indeterminate">
          <Checkbox
            aria-label="Checkbox indeterminado"
            checked="indeterminate"
          />
        </StateCard>
        <StateCard label="Disabled">
          <Checkbox aria-label="Checkbox desabilitado" disabled />
        </StateCard>
        <StateCard label="Focus-visible">
          <ForceState state="focus">
            <Checkbox aria-label="Checkbox em foco" />
          </ForceState>
        </StateCard>
      </div>
    </GallerySection>
  );
}

function ToggleGallery() {
  const [segment, setSegment] = useState('semana');

  return (
    <GallerySection id="gallery-toggle" title="Toggle · §1.4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StateCard label="Off">
          <Toggle aria-label="Toggle desligado" />
        </StateCard>
        <StateCard label="On">
          <Toggle aria-label="Toggle ligado" defaultChecked />
        </StateCard>
        <StateCard label="Disabled">
          <Toggle aria-label="Toggle desabilitado" disabled />
        </StateCard>
        <StateCard label="Focus-visible">
          <ForceState state="focus">
            <Toggle aria-label="Toggle em foco" />
          </ForceState>
        </StateCard>
        <StateCard label={ptBR.devUi.segmentedControl.defaultState}>
          <SegmentedControl
            aria-label={ptBR.devUi.segmentedControl.ariaLabel}
            onValueChange={setSegment}
            options={[
              { label: ptBR.agenda.view.day, value: 'dia' },
              { label: ptBR.agenda.view.week, value: 'semana' },
              { label: ptBR.agenda.view.month, value: 'mes' },
            ]}
            value={segment}
          />
        </StateCard>
        <StateCard label={ptBR.devUi.segmentedControl.hoverState}>
          <ForceState state="hover">
            <SegmentedControl
              aria-label={ptBR.devUi.segmentedControl.hoverAriaLabel}
              onValueChange={setSegment}
              options={[
                { label: ptBR.agenda.view.day, value: 'dia' },
                { label: ptBR.agenda.view.week, value: 'semana' },
                { label: ptBR.agenda.view.month, value: 'mes' },
              ]}
              value={segment}
            />
          </ForceState>
        </StateCard>
        <StateCard label={ptBR.devUi.segmentedControl.focusState}>
          <ForceState state="focus">
            <SegmentedControl
              aria-label={ptBR.devUi.segmentedControl.focusAriaLabel}
              onValueChange={setSegment}
              options={[
                { label: ptBR.agenda.view.day, value: 'dia' },
                { label: ptBR.agenda.view.week, value: 'semana' },
                { label: ptBR.agenda.view.month, value: 'mes' },
              ]}
              value={segment}
            />
          </ForceState>
        </StateCard>
        <StateCard label={ptBR.devUi.segmentedControl.linkState}>
          <SegmentedControl
            aria-label={ptBR.pipeline.boardPhases.ariaLabel}
            options={[
              {
                value: 'pre-vendas',
                label: ptBR.pipeline.boardPhases.preSales,
                href: '/pipeline?fase=pre-vendas',
              },
              {
                value: 'vendas',
                label: ptBR.pipeline.boardPhases.sales,
                href: '/pipeline?fase=vendas',
              },
            ]}
            value="pre-vendas"
          />
        </StateCard>
      </div>
    </GallerySection>
  );
}

function TagGallery() {
  const [selected, setSelected] = useState(false);

  return (
    <GallerySection id="gallery-tag" title="Tag · §2.5">
      <div className="grid gap-3 sm:grid-cols-4">
        <StateCard label="Etapa">
          <Tag>Em negociação</Tag>
        </StateCard>
        <StateCard label="Aviso">
          <Tag className="bg-alerta/8 text-alerta">5 dias parado</Tag>
        </StateCard>
        <StateCard label={ptBR.settings.system.demoData.title}>
          <DemoBadge />
        </StateCard>
        <StateCard label="Chip selecionável">
          <Chip
            onSelectedChange={setSelected}
            selected={selected}
            type="button"
          >
            Sementes
          </Chip>
        </StateCard>
      </div>
    </GallerySection>
  );
}

function BadgeGallery() {
  const variants = [
    { label: 'Default', variant: 'default' },
    { label: 'Secondary', variant: 'secondary' },
    { label: 'Outline', variant: 'outline' },
    { label: 'Destructive', variant: 'destructive' },
  ] as const;

  return (
    <GallerySection id="gallery-badge" title="Badge · §2.5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {variants.map(({ label, variant }) => (
          <StateCard key={variant} label={label}>
            <Badge variant={variant}>{label}</Badge>
          </StateCard>
        ))}
      </div>
    </GallerySection>
  );
}

function UsersGallery() {
  const [revealOpen, setRevealOpen] = useState(false);

  return (
    <>
      <GallerySection id="gallery-users" title="Usuários · §2.6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <StateCard label="Ativo">
            <StatusBadge active />
          </StateCard>
          <StateCard label="Inativo">
            <StatusBadge active={false} />
          </StateCard>
          <StateCard label="Senha temporária">
            <Button onClick={() => setRevealOpen(true)} variant="secondary">
              Prévia da senha temporária
            </Button>
          </StateCard>
        </div>
      </GallerySection>
      <TemporaryPasswordRevealModal
        name="Marina Costa"
        onOpenChange={setRevealOpen}
        open={revealOpen}
        password="Ab3x-D7km-P9tq"
      />
    </>
  );
}

function WhatsappConnectionGallery() {
  return (
    <GallerySection
      id="gallery-whatsapp-connection"
      title="WhatsApp connection · §2.5"
    >
      <div className="grid gap-4 xl:grid-cols-2">
        <StateCard label="Conectado">
          <WhatsappConnection
            canManage
            channelId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            channelLabel="WhatsApp da loja"
            lastError={null}
            phone="+5511999999999"
            preview
            qrCode={null}
            qrExpiresAt={null}
            status="connected"
          />
        </StateCard>
        <StateCard label="QR code atual">
          <WhatsappConnection
            canManage
            channelId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
            channelLabel="WhatsApp da loja"
            lastError={null}
            phone={null}
            preview
            qrCode="zenthor-dev-ui-sample"
            qrExpiresAt="2099-12-31T23:59:59.000Z"
            status="qr_pending"
          />
        </StateCard>
        <StateCard label="Gerando">
          <WhatsappConnection
            canManage
            channelId="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
            channelLabel="WhatsApp da loja"
            lastError={null}
            phone={null}
            preview
            qrCode={null}
            qrExpiresAt={null}
            status="disconnected"
          />
        </StateCard>
      </div>
    </GallerySection>
  );
}

function AvatarGallery() {
  const sizes = [26, 36, 40, 48, 52, 60, 64] as const;

  return (
    <GallerySection id="gallery-avatar" title="Avatar · §1.2">
      <div className="flex flex-wrap items-end gap-4 rounded-card border border-fio bg-branco p-4">
        {sizes.map((size) => (
          <div className="flex flex-col items-center gap-2" key={size}>
            <Avatar name="Maria Costa" size={size} />
            <span className="text-meta">{size}px</span>
          </div>
        ))}
      </div>
    </GallerySection>
  );
}

function TableGallery() {
  return (
    <GallerySection id="gallery-table" title="Table · §2.2">
      <div className="space-y-3">
        <FilterChip
          label="Etapa: Em negociação"
          onRemove={() => undefined}
          removeLabel="Remover filtro Etapa"
        />
        <div className="overflow-hidden rounded-card border border-fio bg-branco">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 px-1">
                  <Checkbox
                    aria-label="Selecionar todos os contatos desta página"
                    checked
                  />
                </TableHead>
                <TableHead className="w-52">Nome</TableHead>
                <TableHead className="w-40">Etapa</TableHead>
                <TableHead className="w-40">Responsável</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow aria-selected="true" data-state="selected">
                <TableCell className="w-10 px-1">
                  <Checkbox aria-label="Selecionar Maria Costa" checked />
                </TableCell>
                <TableCell className="font-semibold text-marinho">
                  Maria Costa
                </TableCell>
                <TableCell>
                  <Tag>Em negociação</Tag>
                </TableCell>
                <TableCell>João Silva</TableCell>
              </TableRow>
              <TableRow className="bg-linha-hover">
                <TableCell className="w-10 px-1">
                  <Checkbox aria-label="Selecionar Ana Lima" />
                </TableCell>
                <TableCell className="font-semibold text-marinho">
                  Ana Lima
                </TableCell>
                <TableCell>
                  <Tag>Qualificação</Tag>
                </TableCell>
                <TableCell>Sem responsável</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="w-10 px-1">
                  <Checkbox aria-label="Selecionar Camila Teixeira" />
                </TableCell>
                <TableCell className="font-semibold text-marinho">
                  Camila Teixeira
                </TableCell>
                <TableCell>
                  <Tag>Lead</Tag>
                </TableCell>
                <TableCell>João Silva</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <TablePagination
            nextHref="/contatos?pagina=2"
            page={1}
            previousHref="/contatos"
            showingLabel="Mostrando 1–3 de 23"
            totalPages={3}
          />
        </div>
      </div>
    </GallerySection>
  );
}

function CardGallery() {
  return (
    <GallerySection id="gallery-card" title="Card · §1.6">
      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Ficha da cliente</CardTitle>
            <CardDescription>Última interação hoje, às 10:42</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Tag>Instagram</Tag>
            <p className="text-body text-marinho">
              Procura uma bicicleta urbana para o dia a dia.
            </p>
          </CardContent>
          <CardFooter className="flex justify-end gap-2">
            <Button size="sm" variant="secondary">
              Ver ficha
            </Button>
            <Button size="sm">Abrir</Button>
          </CardFooter>
        </Card>
        <ConversationRow
          aiAttending
          name="Maria Costa"
          preview="Gostaria de saber mais sobre o modelo."
          stage="Em negociação"
          time="10:42"
          unreadCount={2}
        />
        <div className="space-y-3">
          <LeadCard
            assigneeName="João Silva"
            model="Urbana Z400"
            name="Maria Costa"
            nextAction="Retornar sobre o test ride"
            source="Instagram"
            stagnantDays={2}
          />
          <LeadCard
            name="Carlos Mendes"
            timeAlert={ptBR.pipeline.timeAlerts.qualifiedIdle.replace(
              '{time}',
              '45 min',
            )}
          />
          <KpiCard comparison="Comparação" label="Rótulo" value="0" />
        </div>
      </div>
    </GallerySection>
  );
}

function PageLayoutGallery() {
  const [dialogOpen, setDialogOpen] = useState(true);

  return (
    <GallerySection id="gallery-page-layout" title="Page layout · §1.6–§1.7">
      <div className="grid gap-4 xl:grid-cols-2">
        <StateCard label="PageHeader">
          <PageHeader
            actions={
              <>
                <Button size="sm" variant="secondary">
                  Exportar
                </Button>
                <Button size="sm">Salvar</Button>
              </>
            }
            breadcrumbs={[
              { href: '/estoque', label: 'Estoque' },
              { label: 'Novo modelo' },
            ]}
            subtitle="Cadastre um modelo para compartilhar as informações."
            title="Novo modelo"
          />
        </StateCard>
        <StateCard label="PageContainer">
          <div className="space-y-2">
            <PageContainer
              className="rounded-card border border-dashed border-fio bg-fundo p-3"
              width="form"
            >
              Form width · max-w-240
            </PageContainer>
            <PageContainer
              className="rounded-card border border-dashed border-fio bg-fundo p-3"
              width="full"
            >
              Full width
            </PageContainer>
          </div>
        </StateCard>
        <StateCard label="FormFooter · estático">
          <FormFooter
            cancelHref="/estoque"
            className="static mx-0 mb-0 h-16 px-4"
            form="gallery-form"
            pending={false}
            submitLabel="Salvar modelo"
          />
        </StateCard>
        <StateCard label="Descartar alterações? · aberto">
          <UnsavedChangesDialog
            onCancel={() => setDialogOpen(false)}
            onDiscard={() => setDialogOpen(false)}
            open={dialogOpen}
            preview
          />
        </StateCard>
        <StateCard label="WhatsApp desconectado · admin">
          <WhatsappDisconnectedBanner
            canManageWhatsapp
            initialStatus="disconnected"
          />
        </StateCard>
        <StateCard label="WhatsApp desconectado · seller">
          <WhatsappDisconnectedBanner
            canManageWhatsapp={false}
            initialStatus="disconnected"
          />
        </StateCard>
      </div>
    </GallerySection>
  );
}

function ModalGallery() {
  const [modalOpen, setModalOpen] = useState(false);
  const [radioValue, setRadioValue] = useState('urbana');

  return (
    <GallerySection id="gallery-modal" title="Modal · §1.3">
      <div className="space-y-4 rounded-card border border-fio bg-branco p-4">
        <Button onClick={() => setModalOpen(true)} variant="secondary">
          Abrir modal de exemplo
        </Button>
        <InfoStrip>
          Uma mensagem informativa aparece dentro do diálogo.
        </InfoStrip>
        <RadioCard
          ariaLabel="Modelo de exemplo"
          name="gallery-model"
          onValueChange={setRadioValue}
          options={[
            {
              description: 'Para deslocamentos diários.',
              label: 'Urbana',
              value: 'urbana',
            },
            {
              description: 'Para trajetos leves.',
              label: 'Dobrável',
              value: 'dobravel',
            },
          ]}
          value={radioValue}
        />
        <Modal
          cancelLabel="Cancelar"
          confirmLabel="Confirmar"
          onOpenChange={setModalOpen}
          open={modalOpen}
          title="Confirmar ação"
          subtitle="Revise antes de continuar."
        >
          <p className="text-body text-marinho">
            Esta é uma prévia do conteúdo de um modal.
          </p>
        </Modal>
      </div>
    </GallerySection>
  );
}

function TooltipGallery() {
  return (
    <GallerySection id="gallery-tooltip" title="Tooltip · §1.2">
      <div className="grid gap-3 sm:grid-cols-2">
        <StateCard label="Forçado aberto · direita">
          <Tooltip content="Informações adicionais" open side="right">
            <Button variant="secondary">Passe o mouse</Button>
          </Tooltip>
        </StateCard>
        <StateCard label="Forçado aberto · topo">
          <Tooltip content="Ajuda contextual" open side="top">
            <Button variant="ghost">Ajuda</Button>
          </Tooltip>
        </StateCard>
      </div>
    </GallerySection>
  );
}

function ToastPreview({
  description,
  status,
  title,
}: {
  description: string;
  status: 'error' | 'success';
  title: string;
}) {
  return (
    <div
      aria-label={status === 'error' ? 'Toast de erro' : 'Toast de sucesso'}
      className={cn(
        'flex w-full max-w-90 items-center gap-2 rounded-card border border-fio bg-branco p-4 shadow-floating',
        status === 'success'
          ? 'border-l-4 border-l-verde'
          : 'border-l-4 border-l-alerta',
      )}
      role={status === 'error' ? 'alert' : 'status'}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-semibold leading-5 text-marinho">{title}</p>
        <p className="text-section-subtitle text-texto2">{description}</p>
      </div>
    </div>
  );
}

function ToastGallery() {
  return (
    <GallerySection id="gallery-toast" title="Toast · §1.8">
      <div className="grid gap-3 sm:grid-cols-2">
        <StateCard label="Success">
          <ToastPreview
            description="O contato foi atualizado."
            status="success"
            title="Alterações salvas"
          />
        </StateCard>
        <StateCard label="Error">
          <ToastPreview
            description="Não foi possível salvar as alterações."
            status="error"
            title="Erro ao salvar"
          />
        </StateCard>
      </div>
      <Button
        onClick={() =>
          notify.success(
            'Alterações salvas',
            'Toast disparado pela API compartilhada.',
          )
        }
        variant="secondary"
      >
        Disparar toast real
      </Button>
    </GallerySection>
  );
}

function SkeletonGallery() {
  return (
    <GallerySection id="gallery-skeleton" title="Skeleton · §1.8">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StateCard label="Tabela">
          <TableSkeleton columns={4} />
        </StateCard>
        <StateCard label="Card">
          <CardSkeleton />
        </StateCard>
        <StateCard label="Linha">
          <Skeleton className="h-4 w-1/2" />
        </StateCard>
      </div>
      <div className="rounded-card border border-fio bg-branco p-4">
        <h3 className="mb-4 text-label">Contatos · loading.tsx</h3>
        <ContactsLoadingSkeleton />
      </div>
    </GallerySection>
  );
}

function EmptyStateGallery() {
  return (
    <GallerySection id="gallery-empty-state" title="Empty state · §1.8">
      <div className="grid gap-4 xl:grid-cols-2">
        <StateCard label="Contatos · sem registros">
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={<Button>{ptBR.contacts.newContact}</Button>}
              description={ptBR.contacts.emptyStates.noContactsDescription}
              icon={Users}
              title={ptBR.contacts.emptyStates.noContactsTitle}
            />
          </div>
        </StateCard>
        <StateCard label="Contatos · filtros sem resultado">
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={
                <Button variant="secondary">
                  {ptBR.contacts.clearFilters}
                </Button>
              }
              description={ptBR.contacts.emptyStates.noResultsDescription}
              icon={SearchX}
              title={ptBR.contacts.emptyStates.noResultsTitle}
            />
          </div>
        </StateCard>
        <StateCard label="Estoque · sem modelos">
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={<Button>{ptBR.inventory.newModel}</Button>}
              description={ptBR.inventory.emptyStates.noModelsDescription}
              icon={Box}
              title={ptBR.inventory.emptyStates.noModelsTitle}
            />
          </div>
        </StateCard>
        <StateCard label="Estoque · filtros sem resultado">
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={
                <Button variant="secondary">
                  {ptBR.inventory.emptyStates.clearFilters}
                </Button>
              }
              description={ptBR.inventory.emptyStates.noResultsDescription}
              icon={SearchX}
              title={ptBR.inventory.emptyStates.noResultsTitle}
            />
          </div>
        </StateCard>
        <StateCard label={ptBR.devUi.compactEmptyState}>
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={
                <Button size="sm" variant="secondary">
                  {ptBR.contacts.clearFilters}
                </Button>
              }
              description={ptBR.pipeline.emptyState.description}
              icon={Inbox}
              size="compact"
              title={ptBR.pipeline.emptyState.title}
            />
          </div>
        </StateCard>
      </div>
    </GallerySection>
  );
}

function SidebarGallery() {
  return (
    <GallerySection id="gallery-sidebar-item" title="Sidebar item · §1.2">
      <div className="overflow-x-auto rounded-card border border-fio bg-fundo p-4">
        <aside className="sidebar-shell flex h-128 flex-col items-center bg-marinho pt-5 pb-4">
          <div className="sidebar-logo-size mb-6 flex shrink-0 items-center justify-center">
            <BrandSymbol height={38} variant="negative" width={40} />
          </div>
          <nav
            aria-label="Exemplos de itens da barra lateral"
            className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-x-hidden overflow-y-auto px-2"
          >
            <SidebarItem
              href="/conversas"
              icon={MessageCircle}
              label={ptBR.nav.conversas}
            />
            <ForceState state="hover">
              <SidebarItem
                href="/contatos"
                icon={Users}
                label={ptBR.nav.contatos}
              />
            </ForceState>
            <SidebarItem
              active
              href="/pipeline"
              icon={SquareKanban}
              label={ptBR.nav.pipeline}
            />
            <ForceState state="focus">
              <SidebarItem
                href="/agenda"
                icon={CalendarDays}
                label={ptBR.nav.agenda}
              />
            </ForceState>
          </nav>
          <div className="mt-auto flex w-full shrink-0 flex-col items-center gap-3 px-2">
            <button
              aria-label={ptBR.shell.accountMenu}
              className="flex size-10 shrink-0 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-branco"
              type="button"
            >
              <Avatar name="Ulisses Ferreira" size={36} tone="sidebar" />
            </button>
          </div>
        </aside>
      </div>
    </GallerySection>
  );
}

export function ComponentGallery() {
  return (
    <div className="space-y-10">
      <ButtonGallery />
      <InputGallery />
      <FieldGallery />
      <LoginGallery />
      <UserMenuGallery />
      <SelectGallery />
      <TextareaGallery />
      <CheckboxGallery />
      <ToggleGallery />
      <TooltipGallery />
      <ToastGallery />
      <SkeletonGallery />
      <EmptyStateGallery />
      <TagGallery />
      <BadgeGallery />
      <UsersGallery />
      <WhatsappConnectionGallery />
      <AvatarGallery />
      <TableGallery />
      <CardGallery />
      <PageLayoutGallery />
      <ModalGallery />
      <SidebarGallery />
    </div>
  );
}
