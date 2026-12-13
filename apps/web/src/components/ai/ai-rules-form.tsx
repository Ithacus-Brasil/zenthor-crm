'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { saveAiRulesAction } from '@/app/(app)/ia/actions';
import { AiPageHeader, AiPageFooter } from '@/components/ai/ai-page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Toggle } from '@/components/ui/toggle';
import type { AiRuleRow, AiSettingsRow } from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';

let newRuleKey = 0;

type AiRuleFormRow = {
  key: string;
  id: string | null;
  kind: AiRuleRow['kind'];
  text: string;
  enabled: boolean;
  system_key: string | null;
};

type AiRulesFormProps = {
  settings: AiSettingsRow;
  rules: AiRuleRow[];
  updatedLabel: string;
};

export function AiRulesForm({
  settings,
  rules: initialRules,
  updatedLabel,
}: AiRulesFormProps) {
  const router = useRouter();
  const initialRows: AiRuleFormRow[] = initialRules.map((rule) => ({
    key: rule.id,
    id: rule.id,
    kind: rule.kind,
    text: rule.text,
    enabled: rule.enabled,
    system_key: rule.system_key,
  }));
  const [savedRows, setSavedRows] = useState<AiRuleFormRow[]>(initialRows);
  const [rows, setRows] = useState<AiRuleFormRow[]>(initialRows);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const cancelEditRef = useRef(false);
  const [pendingKind, setPendingKind] = useState<AiRuleRow['kind'] | null>(
    null,
  );
  const [newText, setNewText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pendingDraftDirty = pendingKind !== null && newText.trim() !== '';
  const dirty =
    JSON.stringify(savedRows) !== JSON.stringify(rows) || pendingDraftDirty;

  function commitEdit(key: string, value: string) {
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      return;
    }
    const text = value.trim();
    if (text) {
      setRows((current) =>
        current.map((rule) => (rule.key === key ? { ...rule, text } : rule)),
      );
    }
    setEditingId(null);
    setEditValue('');
  }

  function createPendingRule(
    kind: AiRuleRow['kind'],
    text: string,
  ): AiRuleFormRow {
    return {
      key: `new-${++newRuleKey}`,
      id: null,
      kind,
      text,
      enabled: true,
      system_key: null,
    };
  }

  function addPendingRule() {
    const text = newText.trim();
    if (!pendingKind || !text) return;
    setRows((current) => [...current, createPendingRule(pendingKind, text)]);
    setNewText('');
    setPendingKind(null);
  }

  function save() {
    setError(null);
    const pendingRuleText = newText.trim();
    const pendingRule =
      pendingKind && pendingRuleText
        ? createPendingRule(pendingKind, pendingRuleText)
        : null;
    const submittedRows = pendingRule ? [...rows, pendingRule] : rows;
    const payload = submittedRows.map(({ id, kind, text, enabled }) => ({
      id,
      kind,
      text,
      enabled,
    }));
    startTransition(() => {
      void saveAiRulesAction(payload).then((result) => {
        if ('error' in result) {
          setError(result.error);
          return;
        }
        setSavedRows(submittedRows);
        setRows(submittedRows);
        setPendingKind(null);
        setNewText('');
        router.refresh();
      });
    });
  }

  function renderRule(rule: AiRuleFormRow) {
    const system = rule.system_key !== null;
    const lockedText =
      rule.system_key === 'stock_only'
        ? ptBR.aiSettings.pages.rules.stockOnly
        : ptBR.aiSettings.pages.rules.typingDelay;

    return (
      <li
        className="flex min-h-12 items-center gap-3 border-t border-fio py-2"
        key={rule.key}
      >
        <div className="min-w-0 flex-1">
          {system ? (
            <span className="text-[13px] text-marinho">{rule.text}</span>
          ) : editingId === rule.key ? (
            <Input
              aria-label={ptBR.aiSettings.pages.rules.editRule}
              autoFocus
              maxLength={200}
              onBlur={(event) =>
                commitEdit(rule.key, event.currentTarget.value)
              }
              onChange={(event) => setEditValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitEdit(rule.key, event.currentTarget.value);
                }
                if (event.key === 'Escape') {
                  cancelEditRef.current = true;
                  setEditingId(null);
                }
              }}
              value={editValue}
            />
          ) : (
            <button
              className="w-full text-left text-[13px] text-marinho"
              onClick={() => {
                cancelEditRef.current = false;
                setEditingId(rule.key);
                setEditValue(rule.text);
              }}
              type="button"
            >
              {rule.text}
            </button>
          )}
        </div>
        {system ? (
          <span className="flex shrink-0 items-center gap-1 text-meta text-texto2">
            <Lock aria-hidden="true" size={13} />
            {lockedText}
          </span>
        ) : (
          <>
            <Toggle
              aria-label={`${ptBR.aiSettings.pages.rules.toggleRule}: ${rule.text}`}
              checked={rule.enabled}
              onCheckedChange={(enabled) =>
                setRows((current) =>
                  current.map((item) =>
                    item.key === rule.key ? { ...item, enabled } : item,
                  ),
                )
              }
            />
            <button
              aria-label={`${ptBR.aiSettings.pages.rules.deleteRule}: ${rule.text}`}
              className="rounded-control p-1.5 text-texto2 hover:bg-fundo hover:text-alerta"
              onClick={() =>
                setRows((current) =>
                  current.filter((item) => item.key !== rule.key),
                )
              }
              type="button"
            >
              <Trash2 aria-hidden="true" size={16} />
            </button>
          </>
        )}
      </li>
    );
  }

  function renderGroup(kind: AiRuleRow['kind']) {
    const isNever = kind === 'never';
    const title = isNever
      ? ptBR.aiSettings.pages.rules.neverTitle
      : ptBR.aiSettings.pages.rules.conductTitle;
    const description = isNever
      ? ptBR.aiSettings.pages.rules.neverDescription
      : ptBR.aiSettings.pages.rules.conductDescription;
    const addLabel = isNever
      ? ptBR.aiSettings.pages.rules.addNever
      : ptBR.aiSettings.pages.rules.addConduct;
    const placeholder = isNever
      ? ptBR.aiSettings.pages.rules.newNeverPlaceholder
      : ptBR.aiSettings.pages.rules.newConductPlaceholder;
    const editableCount = rows.filter(
      (rule) => rule.kind === kind && rule.system_key === null,
    ).length;

    return (
      <Card className="border-fio bg-branco p-5" key={kind}>
        <h2 className="text-[15px] font-semibold text-marinho">{title}</h2>
        <p className="mt-1 text-[13px] text-texto2">{description}</p>
        <ul className="mt-3">
          {rows.filter((rule) => rule.kind === kind).map(renderRule)}
          {pendingKind === kind ? (
            <li className="border-t border-fio py-2">
              <Input
                aria-label={addLabel}
                autoFocus
                maxLength={200}
                onChange={(event) => setNewText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addPendingRule();
                  }
                  if (event.key === 'Escape') {
                    setPendingKind(null);
                    setNewText('');
                  }
                }}
                placeholder={placeholder}
                value={newText}
              />
            </li>
          ) : null}
        </ul>
        <Button
          className="mt-3"
          disabled={editableCount >= 30}
          onClick={() => {
            setPendingKind(kind);
            setNewText('');
          }}
          type="button"
          variant="ghost"
        >
          <Plus aria-hidden="true" size={16} />
          {addLabel}
        </Button>
      </Card>
    );
  }

  return (
    <div className="w-full max-w-[688px] space-y-6">
      <AiPageHeader
        description={ptBR.aiSettings.pages.rules.description}
        dirty={dirty}
        enabled={settings.enabled}
        onSave={save}
        saving={pending}
        title={ptBR.aiSettings.pages.rules.title}
      />
      {error ? (
        <Card
          className="border-alerta/20 bg-alerta/8 p-4 text-[13px] text-alerta"
          role="alert"
        >
          {error}
        </Card>
      ) : null}
      {renderGroup('never')}
      {renderGroup('conduct')}
      <AiPageFooter text={updatedLabel} />
    </div>
  );
}
