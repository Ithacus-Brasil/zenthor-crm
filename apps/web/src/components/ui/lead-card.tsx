import Link from 'next/link';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  Clock3,
  Ellipsis,
  MessageCircle,
} from 'lucide-react';
import type { DragEvent } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DemoBadge } from '@/components/ui/demo-badge';
import { Tag } from '@/components/ui/tag';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type LeadCardStage = {
  id: string;
  name: string;
  phase: 'presales' | 'sales';
  system_kind: string | null;
};

type LeadCardProps = {
  assigneeName?: string | null;
  assigneeKind?: 'none' | 'ai' | 'user';
  className?: string;
  contactId?: string;
  conversationId?: string | null;
  currentStageId?: string;
  draggable?: boolean;
  isDemo?: boolean;
  model?: string | null;
  name: string;
  nextAction?: string;
  nextActionTone?: 'default' | 'alert';
  onDragEnd?: () => void;
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onMarkLost?: () => void;
  onMarkWon?: () => void;
  onMoveStage?: (stageId: string) => void;
  onScheduleVisit?: () => void;
  /** A visible shortcut at the bottom of the card, such as "Enviar para vendas". */
  primaryAction?: { label: string; onClick: () => void; disabled?: boolean };
  source?: string | null;
  stagnantDays?: number;
  stages?: LeadCardStage[];
  timeAlert?: string;
  unreadCount?: number;
  wonDateLabel?: string;
};

function LeadCard({
  assigneeName,
  assigneeKind,
  className,
  contactId,
  conversationId,
  currentStageId,
  draggable = false,
  isDemo = false,
  model,
  name,
  nextAction,
  nextActionTone = 'default',
  source,
  stagnantDays,
  timeAlert,
  onDragEnd,
  onDragStart,
  onMarkLost,
  onMarkWon,
  onMoveStage,
  onScheduleVisit,
  primaryAction,
  stages = [],
  unreadCount = 0,
  wonDateLabel,
}: LeadCardProps) {
  const isWon =
    Boolean(wonDateLabel) ||
    stages.find(({ id }) => id === currentStageId)?.system_kind === 'won';
  const canScheduleVisit = Boolean(onScheduleVisit) && !isWon;
  const hasMoveMenu = Boolean(
    onMoveStage || onMarkWon || onMarkLost || canScheduleVisit,
  );
  const actionCount = Number(Boolean(conversationId)) + Number(hasMoveMenu);
  const hasAvatar = assigneeKind === 'ai' || Boolean(assigneeName);
  // Touch screens keep the actions visible, so the avatar sits beside them.
  const touchAvatarOffset =
    actionCount === 2
      ? 'pointer-coarse:right-lead-card-avatar-touch-2'
      : actionCount === 1
        ? 'pointer-coarse:right-lead-card-avatar-touch-1'
        : undefined;

  const content = (
    <>
      <header
        className={cn(
          'flex h-avatar-xs min-w-0 items-center gap-2',
          hasAvatar && 'pr-lead-card-avatar-clearance',
          actionCount > 0 && 'pointer-coarse:pr-lead-card-touch-clearance',
        )}
      >
        <h3 className="flex min-w-0 items-center gap-2 text-size-body font-semibold leading-tight text-marinho">
          <span className="truncate">{name}</span>
        </h3>
      </header>
      {isDemo || model || source ? (
        <div className="mt-2.5 flex min-w-0 items-center gap-2">
          {isDemo ? <DemoBadge /> : null}
          {model ? <Tag className="shrink-0">{model}</Tag> : null}
          {source ? <span className="truncate text-meta">{source}</span> : null}
        </div>
      ) : null}
      {wonDateLabel ? (
        <p className="mt-2.5 flex items-center gap-1.5 text-size-caption font-medium text-marinho">
          <Clock3
            aria-hidden="true"
            className="shrink-0"
            size={14}
            strokeWidth={2}
          />
          <span>{wonDateLabel}</span>
        </p>
      ) : nextAction ? (
        <div
          className={cn(
            'mt-2.5 flex min-w-0 items-start gap-1.5 text-size-caption font-medium',
            nextActionTone === 'alert' ? 'text-alerta' : 'text-marinho',
          )}
          data-tone={nextActionTone}
        >
          <Clock3
            aria-hidden="true"
            className="mt-px shrink-0"
            size={14}
            strokeWidth={2}
          />
          <span className="line-clamp-2 min-w-0 flex-1">{nextAction}</span>
          {unreadCount > 0 ? (
            <span className="ml-auto shrink-0 rounded-full bg-verde px-2 py-px text-size-caption font-semibold text-branco">
              {unreadCount}
            </span>
          ) : null}
        </div>
      ) : null}
      {timeAlert && !isWon ? (
        <p className="mt-2.5 inline-flex rounded-tag bg-destructive/8 px-2 py-compact text-size-caption font-medium leading-tight text-destructive">
          {timeAlert}
        </p>
      ) : stagnantDays !== undefined && !wonDateLabel ? (
        <p className="mt-2.5 inline-flex rounded-tag bg-alerta/8 px-2 py-compact text-size-caption font-medium leading-tight text-alerta">
          {stagnantDays} dias parado
        </p>
      ) : null}
    </>
  );

  return (
    <article
      className={cn(
        'group relative rounded-card border border-fio bg-branco p-lead-card-inset transition-colors',
        className,
      )}
      data-slot="lead-card"
      draggable={draggable}
      onDragEnd={onDragEnd}
      onDragStart={onDragStart}
    >
      {contactId ? (
        <Link
          className="block rounded-control outline-none focus-visible:ring-2 focus-visible:ring-marinho"
          href={`/contatos/${contactId}`}
        >
          {content}
        </Link>
      ) : (
        content
      )}
      {primaryAction ? (
        <Button
          className="mt-2.5 w-full"
          disabled={primaryAction.disabled}
          draggable={false}
          onClick={primaryAction.onClick}
          onDragStart={(event) => event.preventDefault()}
          size="sm"
          type="button"
          variant="secondary"
        >
          {primaryAction.label}
          <ArrowRight aria-hidden="true" size={14} />
        </Button>
      ) : null}
      {hasAvatar ? (
        assigneeKind === 'ai' ? (
          <Avatar
            className={cn(
              'absolute right-lead-card-inset top-lead-card-inset bg-marinho text-branco',
              touchAvatarOffset,
            )}
            name="IA"
            size={26}
          />
        ) : assigneeName ? (
          <Avatar
            className={cn(
              'absolute right-lead-card-inset top-lead-card-inset',
              touchAvatarOffset,
            )}
            name={assigneeName}
            size={26}
          />
        ) : null
      ) : null}
      {actionCount > 0 ? (
        <div
          className={cn(
            'pointer-events-none absolute right-lead-card-menu-inset top-lead-card-menu-top opacity-0 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100',
            // Touch screens have no hover: keep the actions on screen.
            'pointer-coarse:pointer-events-auto pointer-coarse:opacity-100',
          )}
        >
          <div className="relative flex items-center gap-1 bg-branco pl-1 before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-gradient-to-r before:from-transparent before:to-branco before:content-blank">
            {conversationId ? (
              <Tooltip content="Abrir conversa">
                <Button
                  aria-label="Abrir conversa"
                  asChild
                  className="size-8 p-0"
                  onDragStart={(event) => event.preventDefault()}
                  variant="ghost"
                >
                  <Link
                    href={`/conversas?c=${encodeURIComponent(conversationId)}`}
                  >
                    <MessageCircle
                      aria-hidden="true"
                      size={14}
                      strokeWidth={2}
                    />
                  </Link>
                </Button>
              </Tooltip>
            ) : null}
            {hasMoveMenu ? (
              <details
                className="relative"
                onDragStart={(event) => event.preventDefault()}
              >
                <summary
                  aria-label="Mover para"
                  className="flex size-8 cursor-pointer list-none items-center justify-center rounded-control text-texto2 hover:bg-faixa focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho [&::-webkit-details-marker]:hidden"
                >
                  <Ellipsis aria-hidden="true" size={18} strokeWidth={2} />
                </summary>
                <div className="absolute right-0 top-full z-30 mt-1 max-h-72 min-w-52 overflow-y-auto rounded-control border border-fio bg-branco p-1 shadow-floating">
                  <p className="px-2 py-1.5 text-meta">Mover para…</p>
                  {onScheduleVisit && canScheduleVisit ? (
                    <button
                      className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-body text-marinho hover:bg-faixa"
                      onClick={(event) => {
                        event.currentTarget
                          .closest('details')
                          ?.removeAttribute('open');
                        onScheduleVisit();
                      }}
                      type="button"
                    >
                      <CalendarPlus aria-hidden="true" size={15} />
                      Agendar visita
                    </button>
                  ) : null}
                  {(['presales', 'sales'] as const).map((phase) => {
                    const phaseStages = stages.filter(
                      (stage) =>
                        stage.phase === phase &&
                        stage.system_kind !== 'won' &&
                        stage.system_kind !== 'lost',
                    );
                    if (phaseStages.length === 0) return null;

                    return (
                      <div key={phase}>
                        <p className="px-2 py-1 text-meta font-semibold uppercase tracking-wide text-texto2">
                          {phase === 'presales' ? 'Pré-vendas' : 'Vendas'}
                        </p>
                        {phaseStages.map((stage) => (
                          <button
                            aria-current={
                              stage.id === currentStageId ? 'true' : undefined
                            }
                            className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-body text-marinho hover:bg-faixa disabled:cursor-default disabled:opacity-60"
                            disabled={stage.id === currentStageId}
                            key={stage.id}
                            onClick={(event) => {
                              event.currentTarget
                                .closest('details')
                                ?.removeAttribute('open');
                              onMoveStage?.(stage.id);
                            }}
                            type="button"
                          >
                            <Check
                              aria-hidden="true"
                              className={cn(
                                'size-3.5',
                                stage.id === currentStageId
                                  ? 'opacity-100'
                                  : 'opacity-0',
                              )}
                            />
                            {stage.name}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                  {onMarkWon || onMarkLost ? (
                    <div className="mt-1 border-t border-fio pt-1">
                      {onMarkWon ? (
                        <button
                          className="w-full rounded-control px-2 py-1.5 text-left text-body text-marinho hover:bg-faixa"
                          onClick={(event) => {
                            event.currentTarget
                              .closest('details')
                              ?.removeAttribute('open');
                            onMarkWon();
                          }}
                          type="button"
                        >
                          Marcar como ganho
                        </button>
                      ) : null}
                      {onMarkLost ? (
                        <button
                          className="w-full rounded-control px-2 py-1.5 text-left text-body text-marinho hover:bg-faixa"
                          onClick={(event) => {
                            event.currentTarget
                              .closest('details')
                              ?.removeAttribute('open');
                            onMarkLost();
                          }}
                          type="button"
                        >
                          Marcar como perdido
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </details>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export { LeadCard };
