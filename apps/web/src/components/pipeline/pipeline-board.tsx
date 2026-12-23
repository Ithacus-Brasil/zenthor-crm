'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Inbox,
  Plus,
  Search,
  SlidersHorizontal,
  X,
  XCircle,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { moveContactStageAction } from '@/app/(app)/pipeline/actions';
import { LostDialog } from '@/components/pipeline/lost-dialog';
import { WonDialog } from '@/components/pipeline/won-dialog';
import { VisitDialog } from '@/components/visits/visit-dialog';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { LeadCard } from '@/components/ui/lead-card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Tooltip } from '@/components/ui/tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ptBR } from '@/lib/i18n/pt-BR';
import { productLabel } from '@/lib/inventory/product-label';
import {
  countPipelineCards,
  groupPipelineCards,
  nextActionLabel,
  stalledDays,
} from '@/lib/pipeline/board';
import { cardTimeAlert, formatElapsed } from '@/lib/pipeline/time-alerts';
import type { PipelineCardData, PipelineData } from '@/lib/pipeline/page-data';
import type { VisitDialogData } from '@/lib/agenda/page-data';
import { cardNextActionView } from '@/components/pipeline/next-action';
import { notify } from '@/lib/notify';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

type FilterKey = 'q' | 'responsavel' | 'origem' | 'modelo' | 'etiqueta';
type DialogState =
  | { type: 'won'; contact: PipelineCardData }
  | { type: 'lost'; contact: PipelineCardData }
  | { type: 'schedule'; contact: PipelineCardData }
  | null;

const filterKeys: FilterKey[] = [
  'q',
  'responsavel',
  'origem',
  'modelo',
  'etiqueta',
];

const stageColumnClassName =
  'flex min-w-pipeline-column flex-1 flex-col gap-2 rounded-card bg-faixa/45 px-2 py-2.5 max-md:pipeline-column-mobile';
const stageHeaderClassName = 'flex h-6 shrink-0 items-center gap-2 px-1.5';
const showMoreClassName =
  'self-start rounded-control px-1.5 py-1 text-caption hover:bg-faixa hover:text-marinho focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho';

function timestampOf(value: string | null | undefined) {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? 0 : time;
}

function StageCount({
  className,
  count,
}: {
  className: string;
  count: number;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-1.75 py-px text-size-caption font-medium text-texto2',
        className,
      )}
    >
      {count}
    </span>
  );
}

function ColumnEmptyState() {
  return (
    <EmptyState
      className="py-6"
      description={ptBR.pipeline.emptyState.description}
      icon={Inbox}
      size="compact"
      title={ptBR.pipeline.emptyState.title}
    />
  );
}

function leadCardNextAction(card: PipelineCardData): {
  nextAction: string;
  nextActionTone: 'default' | 'alert';
} {
  if (card.nextAction) {
    const view = cardNextActionView(card.nextAction);
    return { nextAction: view.label, nextActionTone: view.tone };
  }

  return {
    nextAction: nextActionLabel(
      card.conversation?.lastMessageDirection ?? null,
      card.conversation?.lastMessageAt ?? null,
    ),
    nextActionTone: 'default',
  };
}

export function PipelineBoard({
  canClaim,
  data,
  visitDialogData,
}: {
  canClaim: boolean;
  data: PipelineData;
  visitDialogData: VisitDialogData;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [cards, setCards] = useState(data.openCards);
  const [wonCards, setWonCards] = useState(data.wonCards);
  const [clockNow, setClockNow] = useState<number | null>(null);
  const [reasonCounts, setReasonCounts] = useState(data.lostReasonCounts);
  const [openCount, setOpenCount] = useState(data.openCount);
  const [salesCount, setSalesCount] = useState(data.salesThisMonthCount);
  const [expandedStages, setExpandedStages] = useState<Set<string>>(
    () => new Set(),
  );
  const [searchValue, setSearchValue] = useState(data.filters.q ?? '');
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const dragContactId = useRef<string | null>(null);
  const dragActive = useRef(false);
  const dialogActive = useRef(false);
  const refreshQueued = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filterRowRef = useRef<HTMLDivElement>(null);
  const searchFormRef = useRef<HTMLFormElement>(null);
  const inlineFiltersRef = useRef<HTMLDivElement>(null);
  const rememberedInlineWidth = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const stageChipsRef = useRef<HTMLElement>(null);
  const boardScrollFrame = useRef<number | null>(null);
  const [activeColumn, setActiveColumn] = useState(0);

  useEffect(() => {
    setCards(data.openCards);
    setWonCards(data.wonCards);
    setReasonCounts(data.lostReasonCounts);
    setOpenCount(data.openCount);
    setSalesCount(data.salesThisMonthCount);
    setSearchValue(data.filters.q ?? '');
  }, [data]);

  useEffect(() => {
    setActiveColumn(0);
    if (boardRef.current) boardRef.current.scrollLeft = 0;
  }, [data.phase]);

  useEffect(() => {
    // Keep the active stage chip in view while the board is swiped.
    const chips = stageChipsRef.current;
    const chip = chips?.children[activeColumn];
    if (!chips || !(chip instanceof HTMLElement) || !chips.offsetParent) return;
    const start =
      Number.parseFloat(window.getComputedStyle(chips).paddingLeft) || 0;
    const visibleStart = chips.scrollLeft + start;
    const visibleEnd = chips.scrollLeft + chips.clientWidth - start;
    if (
      chip.offsetLeft >= visibleStart &&
      chip.offsetLeft + chip.offsetWidth <= visibleEnd
    ) {
      return;
    }
    chips.scrollTo({ left: chip.offsetLeft - start });
  }, [activeColumn]);

  useEffect(
    () => () => {
      if (boardScrollFrame.current !== null) {
        window.cancelAnimationFrame(boardScrollFrame.current);
      }
    },
    [],
  );

  useEffect(() => {
    const updateClock = () => setClockNow(Date.now());
    updateClock();
    const interval = setInterval(updateClock, 30_000);
    return () => clearInterval(interval);
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (dragActive.current || dialogActive.current) {
      refreshQueued.current = true;
      return;
    }

    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshQueued.current = false;
      router.refresh();
    }, 500);
  }, [router]);

  const flushQueuedRefresh = useCallback(() => {
    if (refreshQueued.current) scheduleRefresh();
  }, [scheduleRefresh]);

  useEffect(() => {
    const channel = supabase
      .channel('pipeline-board')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contacts' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [scheduleRefresh, supabase]);

  useEffect(
    () => () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    },
    [],
  );

  useEffect(() => {
    const row = filterRowRef.current;
    if (!row) return;

    const measure = () => {
      const availableWidth = row.clientWidth;
      if (filtersCollapsed) {
        if (
          rememberedInlineWidth.current > 0 &&
          availableWidth >= rememberedInlineWidth.current
        ) {
          setFiltersOpen(false);
          setFiltersCollapsed(false);
        }
        return;
      }

      const searchWidth =
        searchFormRef.current?.getBoundingClientRect().width ?? 0;
      const filtersWidth =
        inlineFiltersRef.current?.getBoundingClientRect().width ?? 0;
      if (searchWidth === 0 && filtersWidth === 0) return;
      const gap =
        Number.parseFloat(window.getComputedStyle(row).columnGap) || 12;
      const inlineWidth = searchWidth + gap + filtersWidth;
      if (inlineWidth > 0) rememberedInlineWidth.current = inlineWidth;
      if (inlineWidth > availableWidth) {
        setFiltersOpen(false);
        setFiltersCollapsed(true);
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);
    observer.observe(row);
    if (searchFormRef.current) observer.observe(searchFormRef.current);
    if (inlineFiltersRef.current) observer.observe(inlineFiltersRef.current);
    return () => observer.disconnect();
  }, [filtersCollapsed]);

  useEffect(() => {
    if (!filtersOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFiltersOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [filtersOpen]);

  const currentFilters = {
    q: data.filters.q ?? '',
    responsavel: data.filters.responsavel ?? '',
    origem: data.filters.origem ?? '',
    modelo: data.filters.modelo ?? '',
    etiqueta: data.filters.etiqueta ?? '',
  };

  function hrefFor(phase = data.phase, key?: FilterKey, value?: string) {
    const params = new URLSearchParams({
      fase: phase === 'pre-vendas' ? 'pre-vendas' : 'vendas',
    });
    const nextFilters = { ...currentFilters };
    if (key) nextFilters[key] = value === 'all' ? '' : (value ?? '');
    for (const filterKey of filterKeys) {
      if (nextFilters[filterKey]) {
        params.set(filterKey, nextFilters[filterKey]);
      }
    }
    return `/pipeline?${params.toString()}`;
  }

  function updateFilter(key: FilterKey, value: string) {
    router.push(hrefFor(data.phase, key, value), { scroll: false });
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilter('q', searchValue.trim());
  }

  function showError(message: string) {
    setErrorBanner(message);
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setErrorBanner(null), 6000);
  }

  function openDialog(
    type: 'won' | 'lost' | 'schedule',
    contact: PipelineCardData,
  ) {
    dialogActive.current = true;
    setDialog({ type, contact });
  }

  function closeDialog() {
    dialogActive.current = false;
    setDialog(null);
    flushQueuedRefresh();
  }

  const firstSalesStage = data.stages.find(
    (stage) =>
      stage.phase === 'sales' &&
      stage.system_kind !== 'won' &&
      stage.system_kind !== 'lost',
  );

  async function moveCard(contactId: string, nextStageId: string) {
    const card = cards.find(({ id }) => id === contactId);
    if (!card || card.stageId === nextStageId || isMoving) return;

    setIsMoving(true);
    setCards((current) =>
      current.map((item) =>
        item.id === contactId
          ? {
              ...item,
              stageId: nextStageId,
              stageEnteredAt: new Date().toISOString(),
            }
          : item,
      ),
    );
    const restore = () =>
      setCards((current) =>
        current.map((item) =>
          item.id === contactId
            ? {
                ...item,
                stageId: card.stageId,
                stageEnteredAt: card.stageEnteredAt,
              }
            : item,
        ),
      );
    try {
      const result = await moveContactStageAction(contactId, nextStageId);
      if (!result?.ok) {
        restore();
        showError(result?.error ?? 'Não foi possível mover o negócio.');
        return;
      }
      if (nextStageId === firstSalesStage?.id && data.phase === 'pre-vendas') {
        notify.success(
          ptBR.pipeline.sendToSales.success.replace(
            '{stage}',
            firstSalesStage.name,
          ),
        );
      }
      router.refresh();
    } catch {
      restore();
      showError('Não foi possível mover o negócio.');
    } finally {
      setIsMoving(false);
    }
  }

  function handleWonSuccess(
    contact: PipelineCardData,
    dateLabel: string,
    soldThisMonth: boolean,
  ) {
    const wonStage = data.stages.find(
      ({ system_kind }) => system_kind === 'won',
    );
    setCards((current) => current.filter(({ id }) => id !== contact.id));
    setOpenCount((count) => Math.max(0, count - 1));
    if (wonStage && soldThisMonth) {
      setSalesCount((count) => count + 1);
      setWonCards((current) => [
        {
          ...contact,
          stageId: wonStage.id,
          wonDateLabel: dateLabel,
        },
        ...current.filter(({ id }) => id !== contact.id),
      ]);
    }
    closeDialog();
    router.refresh();
  }

  function handleLostSuccess(contact: PipelineCardData, reasonId: string) {
    setCards((current) => current.filter(({ id }) => id !== contact.id));
    setOpenCount((count) => Math.max(0, count - 1));
    const reason = data.lostReasons.find(({ id }) => id === reasonId);
    if (reason) {
      setReasonCounts((current) => {
        const existing = current.find(({ id }) => id === reasonId);
        const updated = existing
          ? current.map((entry) =>
              entry.id === reasonId
                ? { ...entry, count: entry.count + 1 }
                : entry,
            )
          : [
              ...current,
              {
                id: reason.id,
                label: reason.label,
                position: reason.position,
                count: 1,
              },
            ];
        return updated.sort(
          (left, right) =>
            right.count - left.count || left.position - right.position,
        );
      });
    }
    closeDialog();
    router.refresh();
  }

  function handleDragStart(contactId: string, event: DragEvent<HTMLElement>) {
    dragContactId.current = contactId;
    dragActive.current = true;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', contactId);
  }

  function handleDragEnd() {
    dragContactId.current = null;
    dragActive.current = false;
    setDropTarget(null);
    flushQueuedRefresh();
  }

  function handleDrop(
    event: DragEvent<HTMLElement>,
    target: 'won' | 'lost' | string,
  ) {
    event.preventDefault();
    const contactId =
      event.dataTransfer.getData('text/plain') || dragContactId.current;
    const card = cards.find(({ id }) => id === contactId);
    if (!card) return;

    if (target === 'won' || target === 'lost') {
      openDialog(target, card);
    } else if (target !== card.stageId) {
      void moveCard(card.id, target);
    }
    setDropTarget(null);
  }

  function dropTargetProps(target: 'won' | 'lost' | string) {
    return {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropTarget(target);
      },
      onDrop: (event: DragEvent<HTMLElement>) => handleDrop(event, target),
    };
  }

  const columns = data.stages.filter(
    (stage) =>
      stage.phase === (data.phase === 'pre-vendas' ? 'presales' : 'sales') &&
      stage.system_kind !== 'won' &&
      stage.system_kind !== 'lost',
  );
  // Newest arrivals first, so a lead that just entered a stage is easy to find.
  const cardsByStage = groupPipelineCards(
    [...cards].sort(
      (left, right) =>
        timestampOf(right.stageEnteredAt) - timestampOf(left.stageEnteredAt),
    ),
  );
  const stageCounts = countPipelineCards(cards);
  const wonStage = data.stages.find(({ system_kind }) => system_kind === 'won');
  const lostTotal = reasonCounts.reduce((sum, reason) => sum + reason.count, 0);
  const hasSideColumn = Boolean(
    (data.phase === 'pre-vendas' && firstSalesStage) || data.lostStageId,
  );
  // Phone only: one chip per board column, synced with the horizontal swipe.
  const stageChips: { key: string; label: string; count: number | null }[] = [
    ...columns.map((stage) => ({
      key: stage.id,
      label: stage.name,
      count: stageCounts.get(stage.id) ?? 0,
    })),
    ...(data.phase === 'vendas' && wonStage
      ? [{ key: 'won', label: 'Ganho', count: wonCards.length }]
      : []),
    ...(hasSideColumn
      ? [
          data.lostStageId
            ? { key: 'lost', label: 'Perdido', count: lostTotal }
            : {
                key: 'send-to-sales',
                label: ptBR.pipeline.sendToSales.title,
                count: null,
              },
        ]
      : []),
  ];

  function boardColumns() {
    return Array.from(
      boardRef.current?.querySelectorAll<HTMLElement>(
        ':scope > [data-board-column]',
      ) ?? [],
    );
  }

  function boardScrollStart(board: HTMLElement) {
    return Number.parseFloat(window.getComputedStyle(board).paddingLeft) || 0;
  }

  function scrollToColumn(index: number) {
    const board = boardRef.current;
    const column = boardColumns()[index];
    if (!board || !column) return;
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    board.scrollTo({
      left: column.offsetLeft - boardScrollStart(board),
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
    setActiveColumn(index);
  }

  function handleBoardScroll() {
    if (boardScrollFrame.current !== null) return;
    boardScrollFrame.current = window.requestAnimationFrame(() => {
      boardScrollFrame.current = null;
      const board = boardRef.current;
      if (!board) return;
      const start = board.scrollLeft + boardScrollStart(board);
      let nearest = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;
      boardColumns().forEach((column, index) => {
        const distance = Math.abs(column.offsetLeft - start);
        if (distance < nearestDistance) {
          nearest = index;
          nearestDistance = distance;
        }
      });
      setActiveColumn(nearest);
    });
  }
  const sourceOptions = Object.entries(ptBR.settings.sources.groups) as [
    string,
    string,
  ][];
  const activeFilterCount = [
    data.canViewAll ? currentFilters.responsavel : '',
    currentFilters.origem,
    currentFilters.modelo,
    currentFilters.etiqueta,
  ].filter(Boolean).length;
  const wonDialog = dialog?.type === 'won' ? dialog : null;
  const lostDialog = dialog?.type === 'lost' ? dialog : null;

  function renderFilterSelects(stacked: boolean) {
    const filterTriggerClassName = cn(
      'gap-1.5 text-size-label font-medium',
      stacked ? 'w-full' : 'w-auto shrink-0',
    );

    return (
      <>
        {data.canViewAll ? (
          <Select
            onValueChange={(value) => updateFilter('responsavel', value)}
            value={currentFilters.responsavel || 'all'}
          >
            <SelectTrigger
              aria-label="Responsável"
              className={filterTriggerClassName}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Responsável: todos</SelectItem>
              <SelectItem value="eu">Meus</SelectItem>
              <SelectItem value="ia">IA</SelectItem>
              <SelectItem value="nenhum">Sem responsável</SelectItem>
              {data.profileOptions.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Select
          onValueChange={(value) => updateFilter('origem', value)}
          value={currentFilters.origem || 'all'}
        >
          <SelectTrigger aria-label="Origem" className={filterTriggerClassName}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Origem: todas</SelectItem>
            {sourceOptions.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          onValueChange={(value) => updateFilter('modelo', value)}
          value={currentFilters.modelo || 'all'}
        >
          <SelectTrigger aria-label="Modelo" className={filterTriggerClassName}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Modelo: todos</SelectItem>
            {data.products.map((product) => (
              <SelectItem key={product.id} value={product.id}>
                {productLabel(product)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          onValueChange={(value) => updateFilter('etiqueta', value)}
          value={currentFilters.etiqueta || 'all'}
        >
          <SelectTrigger
            aria-label="Etiqueta"
            className={filterTriggerClassName}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Etiqueta: todas</SelectItem>
            {data.tagOptions.map((tag) => (
              <SelectItem key={tag.id} value={tag.id}>
                {tag.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </>
    );
  }

  return (
    <div className="flex min-h-full flex-col gap-4">
      <header className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-page-title text-marinho">Pipeline</h1>
          <SegmentedControl
            aria-label={ptBR.pipeline.boardPhases.ariaLabel}
            options={[
              {
                value: 'pre-vendas',
                label: ptBR.pipeline.boardPhases.preSales,
                href: hrefFor('pre-vendas'),
              },
              {
                value: 'vendas',
                label: ptBR.pipeline.boardPhases.sales,
                href: hrefFor('vendas'),
              },
            ]}
            value={data.phase}
          />
        </div>
        <div
          className="flex min-w-0 flex-1 basis-72 flex-wrap items-center justify-end gap-x-4 gap-y-3"
          data-testid="pipeline-filter-row"
          ref={filterRowRef}
        >
          <form
            className="relative w-50 shrink-0 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1"
            data-testid="pipeline-search"
            onSubmit={submitSearch}
            ref={searchFormRef}
          >
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-texto2"
              size={16}
            />
            <Input
              aria-label="Buscar lead"
              className="pl-9 text-size-label"
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Buscar lead"
              value={searchValue}
            />
          </form>
          {filtersCollapsed ? (
            <div className="relative shrink-0">
              <Button
                aria-controls="pipeline-filters-popover"
                aria-expanded={filtersOpen}
                aria-haspopup="dialog"
                iconLeft={SlidersHorizontal}
                onClick={() => setFiltersOpen((open) => !open)}
                size="md"
                variant="secondary"
              >
                <span className="max-sm:sr-only">
                  {ptBR.pipeline.filtersButton}
                </span>
                {activeFilterCount > 0 ? (
                  <span
                    aria-label={ptBR.pipeline.activeFiltersCount}
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-fundo px-1.5 py-0.5 text-meta font-semibold text-marinho"
                    data-testid="pipeline-active-filter-count"
                  >
                    {activeFilterCount}
                  </span>
                ) : null}
              </Button>
              {filtersOpen ? (
                <div
                  aria-label={ptBR.pipeline.filtersPopoverTitle}
                  className="absolute right-0 top-full z-50 mt-2 flex w-72 flex-col gap-3 rounded-control border border-fio bg-branco p-3 shadow-floating"
                  id="pipeline-filters-popover"
                  role="dialog"
                >
                  <h2 className="text-label font-semibold text-marinho">
                    {ptBR.pipeline.filtersPopoverTitle}
                  </h2>
                  <div className="flex flex-col gap-2">
                    {renderFilterSelects(true)}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div
              className="flex shrink-0 items-center gap-4"
              data-testid="pipeline-inline-filters"
              ref={inlineFiltersRef}
            >
              {renderFilterSelects(false)}
              <Button asChild className="shrink-0">
                <Link href="/contatos/novo">Novo lead</Link>
              </Button>
            </div>
          )}
          {filtersCollapsed ? (
            <Button asChild className="shrink-0 max-sm:hidden">
              <Link href="/contatos/novo">Novo lead</Link>
            </Button>
          ) : null}
        </div>
      </header>

      <section
        aria-label={ptBR.pipeline.summary.ariaLabel}
        className="space-y-1"
      >
        <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-size-label">
          <span>
            <strong className="font-semibold text-marinho">{openCount}</strong>{' '}
            <span className="text-texto2">
              {ptBR.pipeline.summary.openDeals(openCount)}
            </span>
          </span>
          {data.phase === 'vendas' ? (
            <>
              <span data-testid="pipeline-visits-this-week">
                <strong className="font-semibold text-marinho">
                  {data.header.visitsThisWeek}
                </strong>{' '}
                <span className="text-texto2">
                  {ptBR.pipeline.summary.visitsThisWeek(
                    data.header.visitsThisWeek,
                  )}
                </span>
              </span>
              <span data-testid="pipeline-sales-this-month">
                {data.header.salesTarget !== null &&
                data.header.salesTarget > 0 ? (
                  <>
                    <strong className="font-semibold text-marinho">
                      {ptBR.pipeline.summary.salesTarget(
                        salesCount,
                        data.header.salesTarget,
                      )}
                    </strong>{' '}
                    <span className="text-texto2">
                      {ptBR.pipeline.summary.salesTargetSuffix}
                    </span>
                  </>
                ) : (
                  <>
                    <strong className="font-semibold text-marinho">
                      {salesCount}
                    </strong>{' '}
                    <span className="text-texto2">
                      {ptBR.pipeline.summary.salesThisMonth(salesCount)}
                    </span>
                  </>
                )}
              </span>
            </>
          ) : null}
        </p>
        {data.reachedOpenLimit ? (
          <p className="text-meta text-texto2">
            Mostrando os 500 mais recentes — use os filtros
          </p>
        ) : null}
      </section>

      {errorBanner ? (
        <div
          className="flex items-center justify-between gap-3 rounded-control border border-alerta/25 bg-alerta/8 px-3 py-2 text-body text-alerta"
          role="alert"
        >
          <span>{errorBanner}</span>
          <button
            aria-label="Fechar aviso"
            className="rounded-control p-1 hover:bg-alerta/10"
            onClick={() => setErrorBanner(null)}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      ) : null}

      {stageChips.length > 1 ? (
        <nav
          aria-label={ptBR.pipeline.mobileStages}
          className="relative -mx-4 -mb-1 flex gap-1.5 overflow-x-auto px-4 scrollbar-none md:hidden"
          ref={stageChipsRef}
        >
          {stageChips.map((chip, index) => {
            const active = index === activeColumn;
            return (
              <button
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-label transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho focus-visible:ring-offset-1',
                  active
                    ? 'border-marinho bg-marinho text-branco'
                    : 'border-fio bg-branco text-marinho',
                )}
                key={chip.key}
                onClick={() => scrollToColumn(index)}
                type="button"
              >
                {chip.label}
                {chip.count !== null ? (
                  <span
                    className={cn(
                      'text-meta tabular-nums',
                      active && 'text-branco opacity-80',
                    )}
                  >
                    {chip.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      ) : null}

      <div
        aria-label="Colunas do pipeline"
        className="relative flex min-h-pipeline-board-min min-w-0 flex-1 gap-3.5 overflow-x-auto max-md:-mx-4 max-md:snap-x max-md:snap-mandatory max-md:gap-2 max-md:overscroll-x-contain max-md:scroll-px-4 max-md:px-4 max-md:scrollbar-none"
        onScroll={handleBoardScroll}
        ref={boardRef}
      >
        {columns.map((stage) => {
          const stageCards = cardsByStage.get(stage.id) ?? [];
          const expanded = expandedStages.has(stage.id);
          const visibleCards = expanded ? stageCards : stageCards.slice(0, 20);
          const remaining = Math.max(
            0,
            stageCards.length - visibleCards.length,
          );

          return (
            <section
              aria-label={stage.name}
              className={cn(
                stageColumnClassName,
                dropTarget === stage.id && 'ring-2 ring-marinho',
              )}
              data-board-column
              key={stage.id}
              {...dropTargetProps(stage.id)}
            >
              <header className={stageHeaderClassName}>
                <h2 className="flex min-w-0 items-center gap-2 text-size-body font-semibold text-marinho">
                  <span className="truncate">{stage.name}</span>
                  <StageCount
                    className="bg-branco"
                    count={stageCounts.get(stage.id) ?? 0}
                  />
                </h2>
                <Tooltip content={`Novo lead em ${stage.name}`}>
                  <Button
                    aria-label={`Novo lead em ${stage.name}`}
                    asChild
                    className="-my-1 -mr-2 ml-auto size-8 shrink-0 p-0 text-texto2 hover:text-marinho"
                    variant="ghost"
                  >
                    <Link
                      href={`/contatos/novo?etapa=${encodeURIComponent(stage.id)}`}
                    >
                      <Plus aria-hidden="true" size={16} />
                    </Link>
                  </Button>
                </Tooltip>
              </header>
              <div className="flex flex-col gap-2">
                {visibleCards.map((card) => {
                  const alert =
                    clockNow === null
                      ? null
                      : cardTimeAlert({
                          stage,
                          stageEnteredAt: card.stageEnteredAt,
                          lastMessageAt:
                            card.conversation?.lastMessageAt ?? null,
                          lastMessageDirection:
                            card.conversation?.lastMessageDirection ?? null,
                          thresholds: data.timeAlerts,
                          now: clockNow,
                        });
                  const timeAlert = alert
                    ? ptBR.pipeline.timeAlerts[
                        alert.kind === 'qualified_idle'
                          ? 'qualifiedIdle'
                          : 'unanswered'
                      ].replace('{time}', formatElapsed(alert.minutes))
                    : undefined;
                  const canScheduleVisit =
                    card.assigneeKind === 'user' ||
                    canClaim ||
                    visitDialogData.canReassign;

                  return (
                    <LeadCard
                      assigneeKind={
                        card.assigneeKind === 'ai'
                          ? 'ai'
                          : card.assigneeKind === 'user'
                            ? 'user'
                            : 'none'
                      }
                      assigneeName={card.assigneeName}
                      className="cursor-grab active:cursor-grabbing"
                      contactId={card.id}
                      conversationId={card.conversation?.id}
                      currentStageId={card.stageId}
                      draggable={!isMoving}
                      isDemo={card.isDemo}
                      key={card.id}
                      model={card.model}
                      name={card.name}
                      {...leadCardNextAction(card)}
                      onDragEnd={handleDragEnd}
                      onDragStart={(event) => handleDragStart(card.id, event)}
                      onMarkLost={() => openDialog('lost', card)}
                      onMarkWon={() => openDialog('won', card)}
                      onMoveStage={(stageId) => void moveCard(card.id, stageId)}
                      onScheduleVisit={
                        data.stages.find(({ id }) => id === card.stageId)
                          ?.system_kind === 'won' || !canScheduleVisit
                          ? undefined
                          : () => openDialog('schedule', card)
                      }
                      primaryAction={
                        data.phase === 'pre-vendas' &&
                        firstSalesStage &&
                        stage.system_kind === 'qualified'
                          ? {
                              disabled: isMoving,
                              label: ptBR.pipeline.sendToSales.button,
                              onClick: () =>
                                void moveCard(card.id, firstSalesStage.id),
                            }
                          : undefined
                      }
                      source={card.sourceLabel}
                      stages={data.stages}
                      stagnantDays={
                        stalledDays(card.stageEnteredAt) ?? undefined
                      }
                      timeAlert={timeAlert}
                      unreadCount={card.conversation?.unreadCount ?? 0}
                    />
                  );
                })}
                {stageCards.length === 0 ? <ColumnEmptyState /> : null}
                {remaining > 0 ? (
                  <button
                    className={showMoreClassName}
                    onClick={() =>
                      setExpandedStages((current) => {
                        const next = new Set(current);
                        next.add(stage.id);
                        return next;
                      })
                    }
                    type="button"
                  >
                    + {remaining} negócios
                  </button>
                ) : expanded && stageCards.length > 20 ? (
                  <button
                    className={showMoreClassName}
                    onClick={() =>
                      setExpandedStages((current) => {
                        const next = new Set(current);
                        next.delete(stage.id);
                        return next;
                      })
                    }
                    type="button"
                  >
                    Mostrar menos
                  </button>
                ) : null}
              </div>
            </section>
          );
        })}

        {data.phase === 'vendas' && wonStage ? (
          <section
            aria-label="Ganho"
            className={cn(
              stageColumnClassName,
              dropTarget === 'won' && 'ring-2 ring-verde',
            )}
            data-board-column
            {...dropTargetProps('won')}
          >
            <header className={stageHeaderClassName}>
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-verde"
              />
              <h2 className="flex min-w-0 items-center gap-2 text-size-body font-semibold text-marinho">
                <span className="truncate">Ganho</span>
                <StageCount className="bg-branco" count={wonCards.length} />
              </h2>
            </header>
            <div className="flex flex-col gap-2">
              {wonCards.length > 0 ? (
                wonCards.map((card) => (
                  <LeadCard
                    assigneeKind={
                      card.assigneeKind === 'ai'
                        ? 'ai'
                        : card.assigneeKind === 'user'
                          ? 'user'
                          : 'none'
                    }
                    assigneeName={card.assigneeName}
                    contactId={card.id}
                    conversationId={card.conversation?.id}
                    key={card.id}
                    isDemo={card.isDemo}
                    model={card.model}
                    name={card.name}
                    source={card.sourceLabel}
                    wonDateLabel={card.wonDateLabel}
                  />
                ))
              ) : (
                <ColumnEmptyState />
              )}
            </div>
          </section>
        ) : null}

        {hasSideColumn ? (
          <div
            className="flex w-pipeline-lost-column shrink-0 flex-col gap-3.5 max-md:pipeline-column-mobile"
            data-board-column
          >
            {data.phase === 'pre-vendas' && firstSalesStage ? (
              <section
                aria-label={ptBR.pipeline.sendToSales.title}
                className={cn(
                  'flex flex-col gap-2.5 rounded-card border border-dashed border-marinho/40 bg-branco px-3.5 py-2.5',
                  dropTarget === firstSalesStage.id && 'ring-2 ring-marinho',
                )}
                {...dropTargetProps(firstSalesStage.id)}
              >
                <header className="flex min-h-6 shrink-0 items-start gap-2">
                  <ArrowRight
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-marinho"
                    size={16}
                  />
                  <h2 className="min-w-0 text-size-body font-semibold leading-tight text-marinho">
                    {ptBR.pipeline.sendToSales.title}
                  </h2>
                </header>
                <p className="text-meta">
                  {ptBR.pipeline.sendToSales.hint.replace(
                    '{stage}',
                    firstSalesStage.name,
                  )}
                </p>
                <Link
                  className="inline-flex items-center gap-1 self-start whitespace-nowrap rounded-control pt-1 text-size-label font-semibold text-marinho hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                  href={hrefFor('vendas')}
                >
                  {ptBR.pipeline.sendToSales.open}
                  <ArrowRight aria-hidden="true" size={14} />
                </Link>
              </section>
            ) : null}

            {data.lostStageId ? (
              <section
                aria-label="Perdido"
                className={cn(
                  'flex flex-col gap-2.5 rounded-card border border-fio bg-branco px-3.5 py-2.5',
                  data.phase === 'vendas' && 'flex-1',
                  dropTarget === 'lost' && 'ring-2 ring-alerta',
                )}
                {...dropTargetProps('lost')}
              >
                <header className="flex h-6 shrink-0 items-center gap-2">
                  <XCircle
                    aria-hidden="true"
                    className="shrink-0 text-alerta"
                    size={16}
                  />
                  <h2 className="flex min-w-0 items-center gap-2 text-size-body font-semibold text-marinho">
                    <span className="truncate">Perdido</span>
                    <StageCount className="bg-fundo" count={lostTotal} />
                  </h2>
                </header>
                <p className="text-meta">
                  Motivo é obrigatório ao marcar perdido.
                </p>
                {reasonCounts.length > 0 ? (
                  <ul
                    aria-label="Perdas no mês por motivo"
                    className="flex flex-col gap-2.5"
                  >
                    {reasonCounts.map((reason) => (
                      <li
                        className="flex items-center gap-1.5 border-t border-fio py-1.5 text-size-label text-marinho"
                        key={reason.id}
                      >
                        <span className="min-w-0 flex-1 break-words">
                          {reason.label}
                        </span>
                        <span className="shrink-0 font-semibold">
                          {reason.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="border-t border-fio py-1.5 text-meta">
                    Nenhuma perda neste mês
                  </p>
                )}
                <Link
                  className="inline-flex items-center gap-1 self-start whitespace-nowrap rounded-control pt-1 text-size-label font-semibold text-marinho hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                  href={`/contatos?etapa=${encodeURIComponent(data.lostStageId)}`}
                >
                  Lista de retomada
                  <ArrowRight aria-hidden="true" size={14} />
                </Link>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      {wonDialog ? (
        <WonDialog
          contact={wonDialog.contact}
          key={wonDialog.contact.id}
          onOpenChange={(open) => {
            if (!open) closeDialog();
          }}
          onSuccess={(dateLabel, soldThisMonth) =>
            handleWonSuccess(wonDialog.contact, dateLabel, soldThisMonth)
          }
          open
          products={data.products}
        />
      ) : null}
      {lostDialog ? (
        <LostDialog
          contact={lostDialog.contact}
          key={lostDialog.contact.id}
          onOpenChange={(open) => {
            if (!open) closeDialog();
          }}
          onSuccess={(reasonId) =>
            handleLostSuccess(lostDialog.contact, reasonId)
          }
          open
          products={data.products}
          reasons={data.lostReasons}
        />
      ) : null}
      {dialog?.type === 'schedule' ? (
        <VisitDialog
          canReassign={visitDialogData.canReassign}
          canScheduleUnassigned={visitDialogData.canScheduleUnassigned}
          contact={{
            id: dialog.contact.id,
            name: dialog.contact.name,
            phone: dialog.contact.phone,
            modelInterestId: dialog.contact.modelId,
            assigneeUserId: dialog.contact.assigneeUserId ?? null,
            assigneeName: dialog.contact.assigneeName,
          }}
          currentUserId={visitDialogData.currentUserId}
          holidays={visitDialogData.holidays}
          hours={visitDialogData.hours}
          m5At={visitDialogData.m5At}
          m5Enabled={visitDialogData.m5Enabled}
          mode="create"
          onOpenChange={(open) => {
            if (!open) closeDialog();
          }}
          onSuccess={() => {
            closeDialog();
            router.refresh();
          }}
          open
          profiles={visitDialogData.profiles}
          products={visitDialogData.products}
        />
      ) : null}
    </div>
  );
}
