'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ConversationRow } from '@/components/ui/conversation-row';
import { InfoStrip, Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { KpiCard } from '@/components/ui/kpi-card';
import { LeadCard } from '@/components/ui/lead-card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { RadioCard } from '@/components/ui/radio-card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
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

function ShowcasePanel({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <article className="space-y-4 rounded-card border border-fio bg-branco p-4">
      <h3 className="text-section-title">{title}</h3>
      {children}
    </article>
  );
}

export function ComponentGallery() {
  const [inventoryFilter, setInventoryFilter] = useState<'electric' | 'all'>(
    'electric',
  );
  const [period, setPeriod] = useState('novos');
  const [automatic, setAutomatic] = useState(true);
  const [model, setModel] = useState('z400');
  const [inlineLostReason, setInlineLostReason] = useState('preco');
  const [modalLostReason, setModalLostReason] = useState('preco');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section aria-labelledby="design-components" className="space-y-5">
      <header className="space-y-2">
        <h2 className="text-section-title" id="design-components">
          Componentes
        </h2>
        <p className="text-meta">
          Elementos compartilhados com dados fictícios de uma loja de veículos
          elétricos.
        </p>
      </header>

      <div
        className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-[auto_auto_auto_auto_minmax(230px,1.2fr)_minmax(220px,1fr)_minmax(180px,0.9fr)]"
        data-testid="component-gallery-first-row"
      >
        <Button>Botão</Button>
        <Button variant="secondary">Botão</Button>
        <div className="pt-2">
          <Tag>Etiqueta</Tag>
        </div>
        <div className="pt-1">
          <Avatar name="Maria Clara Souza" />
        </div>
        <ConversationRow
          aiAttending
          avatarName="Maria Clara Souza"
          className="rounded-card border border-fio"
          name="Nome do cliente"
          preview="Prévia da última mensagem"
          stage="Etiqueta"
          time="10:42"
          unreadCount={2}
        />
        <LeadCard
          assigneeName="Maria Clara"
          model="Etiqueta"
          name="Nome do cliente"
          nextAction="Visita sáb., 10h"
          source="Instagram"
          stagnantDays={5}
        />
        <KpiCard comparison="Comparação" label="Rótulo" value="0" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ShowcasePanel title="Botões, etiquetas e avatares">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Primário</Button>
            <Button variant="secondary">Secundário</Button>
            <Button variant="ghost">Discreto</Button>
            <Button variant="destructive">Excluir</Button>
            <Button size="sm">Pequeno</Button>
            <Button disabled>Desabilitado</Button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Tag>Em negociação</Tag>
            {[26, 36, 40, 52, 60].map((size) => (
              <Avatar
                key={size}
                name="Mariana Costa"
                size={size as 26 | 36 | 40 | 52 | 60}
              />
            ))}
          </div>
        </ShowcasePanel>

        <ShowcasePanel title="Filtros e alternância">
          <div className="flex flex-wrap items-center gap-2">
            <Chip
              onSelectedChange={() => setInventoryFilter('electric')}
              selected={inventoryFilter === 'electric'}
            >
              Elétricas
            </Chip>
            <Chip
              onSelectedChange={() => setInventoryFilter('all')}
              selected={inventoryFilter === 'all'}
            >
              Todas
            </Chip>
          </div>
          <SegmentedControl
            ariaLabel="Filtro de leads"
            onValueChange={setPeriod}
            options={[
              { label: 'Todos', value: 'todos' },
              { label: 'Novos', value: 'novos' },
              { label: 'Em andamento', value: 'andamento' },
            ]}
            value={period}
          />
          <div className="flex items-center gap-3">
            <Toggle
              aria-label="Atendimento automático"
              checked={automatic}
              onCheckedChange={setAutomatic}
            />
            <span className="text-body">Atendimento automático</span>
            <Toggle aria-label="Notificações pausadas" />
          </div>
        </ShowcasePanel>

        <ShowcasePanel title="Conversas e oportunidades">
          <div className="space-y-3">
            <ConversationRow
              aiAttending
              className="rounded-card border border-fio"
              name="Mariana Costa"
              preview="Gostaria de saber se a scooter está disponível."
              stage="Qualificado"
              time="10:42"
              unreadCount={2}
            />
            <ConversationRow
              className="rounded-card border border-fio"
              name="Rafael Lima"
              preview="Combinado, nos vemos na loja amanhã."
              stage="Visita marcada"
              time="Ontem"
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <LeadCard
              assigneeName="Mariana Costa"
              model="Zenth 400"
              name="Carlos Ferreira"
              nextAction="Retornar hoje, 16h"
              source="Instagram"
              stagnantDays={5}
            />
            <LeadCard
              assigneeName="Rafael Lima"
              model="Zenth Urban"
              name="Ana Paula Mendes"
              nextAction="Visita amanhã, 9h"
              source="Indicação"
            />
          </div>
        </ShowcasePanel>

        <ShowcasePanel title="Indicadores e tabela">
          <div className="grid gap-3 sm:grid-cols-2">
            <KpiCard
              comparison="+2 em relação ao mês passado"
              label="Vendas do mês"
              value={12}
            />
            <KpiCard
              comparison="Meta: 20 unidades"
              label="Visitas agendadas"
              value={16}
            />
          </div>
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-meta">
                <span>Pré-vendas</span>
                <span>64%</span>
              </div>
              <ProgressBar label="Pré-vendas" value={64} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-meta">
                <span>Vendas</span>
                <span>42%</span>
              </div>
              <ProgressBar label="Vendas" tone="sales" value={42} />
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Modelo</TableHead>
                <TableHead>Etapa</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Mariana Costa</TableCell>
                <TableCell>Zenth 400</TableCell>
                <TableCell>Visita marcada</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Rafael Lima</TableCell>
                <TableCell>Zenth Urban</TableCell>
                <TableCell>Proposta</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </ShowcasePanel>

        <ShowcasePanel title="Campos e seleção">
          <label className="block space-y-2 text-label" htmlFor="gallery-name">
            Nome do cliente
            <Input
              defaultValue="Mariana Costa"
              id="gallery-name"
              placeholder="Digite um nome"
            />
          </label>
          <label className="block space-y-2 text-label">
            Modelo de interesse
            <Select onValueChange={setModel} value={model}>
              <SelectTrigger aria-label="Modelo de interesse">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="z400">Zenth 400</SelectItem>
                <SelectItem value="urban">Zenth Urban</SelectItem>
                <SelectItem value="city">Zenth City</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="block space-y-2 text-label" htmlFor="gallery-note">
            Observação
            <Textarea
              defaultValue="Prefere contato no período da tarde."
              id="gallery-note"
              rows={3}
            />
          </label>
          <RadioCard
            ariaLabel="Motivo da perda"
            name="gallery-lost-reason"
            onValueChange={setInlineLostReason}
            options={[
              {
                description: 'O valor ficou acima do orçamento.',
                label: 'Preço',
                value: 'preco',
              },
              {
                description: 'Escolheu outra opção de mobilidade.',
                label: 'Concorrente',
                value: 'concorrente',
              },
            ]}
            value={inlineLostReason}
          />
        </ShowcasePanel>

        <ShowcasePanel title="Modal e informação">
          <InfoStrip>
            A equipe poderá retomar este contato conforme a configuração da
            loja.
          </InfoStrip>
          <Button onClick={() => setModalOpen(true)} variant="secondary">
            Abrir modal de exemplo
          </Button>
          <Modal
            confirmLabel="Salvar motivo"
            info="O contato poderá ser reaberto se voltar a demonstrar interesse."
            onConfirm={() => setModalOpen(false)}
            onOpenChange={setModalOpen}
            open={modalOpen}
            subtitle="Registre o principal motivo para manter os relatórios atualizados."
            title="Marcar oportunidade como perdida"
          >
            <RadioCard
              ariaLabel="Motivo da perda no modal"
              name="gallery-modal-lost-reason"
              onValueChange={setModalLostReason}
              options={[
                { label: 'Preço', value: 'preco' },
                { label: 'Prazo', value: 'prazo' },
              ]}
              value={modalLostReason}
            />
          </Modal>
        </ShowcasePanel>
      </div>
    </section>
  );
}
