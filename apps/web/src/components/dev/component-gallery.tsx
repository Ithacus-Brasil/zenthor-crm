'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { LoaderCircle, Plus } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { ConversationRow } from '@/components/ui/conversation-row';
import { ForceState } from '@/components/dev/force-state';
import { Input } from '@/components/ui/input';
import { KpiCard } from '@/components/ui/kpi-card';
import { LeadCard } from '@/components/ui/lead-card';
import { InfoStrip, Modal } from '@/components/ui/modal';
import { RadioCard } from '@/components/ui/radio-card';
import { SegmentedControl } from '@/components/ui/segmented-control';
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
import { Tag } from '@/components/ui/tag';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';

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
  { label: 'Default', value: 'default' },
  { label: 'Secondary', value: 'secondary' },
  { label: 'Outline', value: 'outline' },
  { label: 'Ghost', value: 'ghost' },
  { label: 'Destructive', value: 'destructive' },
  { label: 'Link', value: 'link' },
] as const;

const buttonSizes = [
  { label: 'Default', value: 'default' },
  { label: 'Small', value: 'sm' },
  { label: 'Large', value: 'lg' },
  { label: 'Icon', value: 'icon' },
] as const;

const buttonStates = [
  { label: 'Default', value: 'default' },
  { label: 'Hover', value: 'hover' },
  { label: 'Active', value: 'active' },
  { label: 'Focus-visible', value: 'focus-visible' },
  { label: 'Disabled', value: 'disabled' },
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
                      const isIcon = size.value === 'icon';
                      const isLoading = state.value === 'loading';
                      const control = (
                        <Button
                          aria-label={
                            isIcon
                              ? `${variant.label} ${state.label}`
                              : undefined
                          }
                          disabled={state.value === 'disabled' || isLoading}
                          size={size.value}
                          variant={variant.value}
                        >
                          {isLoading ? (
                            <LoaderCircle
                              aria-hidden="true"
                              className={isLoading ? 'animate-spin' : undefined}
                              size={16}
                            />
                          ) : isIcon ? (
                            <Plus aria-hidden="true" size={16} />
                          ) : null}
                          {isIcon ? null : 'Salvar'}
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
          </article>
        ))}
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
      label: 'Error',
      control: (
        <Input
          aria-invalid="true"
          aria-label="Input com erro"
          className="border-alerta"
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

function SelectSample({ state }: { state: string }) {
  const isError = state === 'Error';
  const isPlaceholder = state === 'Placeholder';
  const select = (
    <Select
      defaultValue={isPlaceholder ? undefined : 'urbana'}
      disabled={state === 'Disabled'}
    >
      <SelectTrigger
        aria-invalid={isError}
        aria-label={`Select ${state}`}
        className={isError ? 'border-alerta' : undefined}
      >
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
      label: 'Error',
      control: (
        <Textarea
          aria-invalid="true"
          aria-label="Textarea com erro"
          className="border-alerta"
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
      <div className="grid gap-3 sm:grid-cols-3">
        <StateCard label="Unchecked">
          <Checkbox aria-label="Checkbox desmarcado" />
        </StateCard>
        <StateCard label="Checked">
          <Checkbox aria-label="Checkbox marcado" defaultChecked />
        </StateCard>
        <StateCard label="Disabled">
          <Checkbox aria-label="Checkbox desabilitado" disabled />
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
        <StateCard label="Segmented control">
          <SegmentedControl
            ariaLabel="Período de exemplo"
            onValueChange={setSegment}
            options={[
              { label: 'Dia', value: 'dia' },
              { label: 'Semana', value: 'semana' },
              { label: 'Mês', value: 'mes' },
            ]}
            value={segment}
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
      <div className="grid gap-3 sm:grid-cols-3">
        <StateCard label="Etapa">
          <Tag>Em negociação</Tag>
        </StateCard>
        <StateCard label="Aviso">
          <Tag className="bg-alerta/8 text-alerta">5 dias parado</Tag>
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
      <div className="overflow-hidden rounded-card border border-fio bg-branco">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Etapa</TableHead>
              <TableHead>Responsável</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="font-semibold text-marinho">
                Maria Costa
              </TableCell>
              <TableCell>
                <Tag>Em negociação</Tag>
              </TableCell>
              <TableCell>João Silva</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-semibold text-marinho">
                Ana Lima
              </TableCell>
              <TableCell>
                <Tag>Qualificação</Tag>
              </TableCell>
              <TableCell>Sem responsável</TableCell>
            </TableRow>
          </TableBody>
        </Table>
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
          <KpiCard comparison="Comparação" label="Rótulo" value="0" />
        </div>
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

function PlaceholderGallerySection({
  id,
  title,
  text,
}: {
  id: string;
  text: string;
  title: string;
}) {
  return (
    <GallerySection id={id} title={title}>
      <article className="rounded-card border border-dashed border-fio bg-branco p-8 text-center text-meta">
        {text}
      </article>
    </GallerySection>
  );
}

export function ComponentGallery() {
  return (
    <div className="space-y-10">
      <ButtonGallery />
      <InputGallery />
      <SelectGallery />
      <TextareaGallery />
      <CheckboxGallery />
      <ToggleGallery />
      <TagGallery />
      <BadgeGallery />
      <AvatarGallery />
      <TableGallery />
      <CardGallery />
      <ModalGallery />
      <PlaceholderGallerySection
        id="gallery-toast"
        text="Ainda não existe · §1.8"
        title="Toast · §1.8"
      />
      <PlaceholderGallerySection
        id="gallery-empty-state"
        text="Ainda não existe · §1.8"
        title="Empty state · §1.8"
      />
      <PlaceholderGallerySection
        id="gallery-sidebar-item"
        text="Ainda não existe · §1.2"
        title="Sidebar item · §1.2"
      />
      <PlaceholderGallerySection
        id="gallery-skeleton"
        text="Ainda não existe · §1.8"
        title="Skeleton · §1.8"
      />
      <PlaceholderGallerySection
        id="gallery-tooltip"
        text="Ainda não existe · §1.2"
        title="Tooltip · §1.2"
      />
    </div>
  );
}
