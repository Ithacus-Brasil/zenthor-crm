'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { saveAiFaqsAction } from '@/app/(app)/ia/actions';
import { AiPageHeader, AiPageFooter } from '@/components/ai/ai-page-header';
import { AiSection } from '@/components/ai/ai-section';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import type { AiFaqRow, AiSettingsRow } from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

let newFaqKey = 0;

const copy = ptBR.aiSettings.pages.faqs;

type AiFaqFormRow = {
  key: string;
  id: string | null;
  question: string;
  answer: string;
  enabled: boolean;
};

export function AiFaqsForm({
  settings,
  faqs: initialFaqs,
  updatedLabel,
}: {
  settings: AiSettingsRow;
  faqs: AiFaqRow[];
  updatedLabel: string;
}) {
  const router = useRouter();
  const initialRows: AiFaqFormRow[] = initialFaqs.map((faq) => ({
    key: faq.id,
    id: faq.id,
    question: faq.question,
    answer: faq.answer,
    enabled: faq.enabled,
  }));
  const [savedRows, setSavedRows] = useState<AiFaqFormRow[]>(initialRows);
  const [rows, setRows] = useState<AiFaqFormRow[]>(initialRows);
  const [pending, startTransition] = useTransition();
  // Rows whose "Ativar resposta" switch the user flipped by hand this visit.
  const toggledRef = useRef(new Set<string>());
  const dirty = JSON.stringify(savedRows) !== JSON.stringify(rows);

  function save() {
    const payload = rows.map(({ id, question, answer, enabled }) => ({
      id,
      question,
      answer,
      enabled,
    }));
    startTransition(() => {
      void saveAiFaqsAction(payload)
        .then((result) => {
          if ('error' in result) {
            notify.error(result.error);
            return;
          }
          setSavedRows(rows);
          notify.success(ptBR.aiSettings.common.saveSuccess);
          router.refresh();
        })
        .catch(() => notify.error(ptBR.aiSettings.common.saveError));
    });
  }

  function updateRow(index: number, changes: Partial<AiFaqFormRow>) {
    setRows((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...changes } : item,
      ),
    );
  }

  return (
    <div className="w-full max-w-form-ai space-y-4">
      <AiPageHeader
        description={copy.description}
        dirty={dirty}
        enabled={settings.enabled}
        onSave={save}
        saving={pending}
        title={copy.title}
      />
      {rows.length === 0 ? (
        <AiSection>
          <p className="text-size-label text-texto2">{copy.empty}</p>
        </AiSection>
      ) : null}
      {rows.map((faq, index) => {
        const answerEmpty = faq.answer.trim() === '';
        return (
          <AiSection className="space-y-3" key={faq.key}>
            <div className="flex items-end gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor={`ai-faq-question-${index}`}>
                  {copy.question}
                </Label>
                <Input
                  id={`ai-faq-question-${index}`}
                  maxLength={200}
                  onChange={(event) =>
                    updateRow(index, { question: event.target.value })
                  }
                  value={faq.question}
                />
              </div>
              <label
                className="flex h-10 shrink-0 items-center gap-1 text-size-caption font-medium text-texto2"
                title={answerEmpty ? copy.emptyAnswer : undefined}
              >
                <span>{copy.toggle}</span>
                <Toggle
                  aria-label={`${copy.toggle}: ${faq.question}`}
                  checked={faq.enabled}
                  disabled={answerEmpty}
                  onCheckedChange={(enabled) => {
                    toggledRef.current.add(faq.key);
                    updateRow(index, { enabled });
                  }}
                />
              </label>
              <Button
                aria-label={`${copy.delete}: ${faq.question}`}
                className="text-texto2 hover:text-alerta"
                onClick={() =>
                  setRows((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
                iconOnly={Trash2}
                type="button"
                variant="ghost"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ai-faq-answer-${index}`}>{copy.answer}</Label>
              <Textarea
                id={`ai-faq-answer-${index}`}
                maxLength={1000}
                onChange={(event) => {
                  const answer = event.target.value;
                  const empty = answer.trim() === '';
                  // "Escreva a resposta para ligar": the first answer turns
                  // the question on, unless its switch was set by hand.
                  const turnOn =
                    !empty &&
                    answerEmpty &&
                    !faq.enabled &&
                    !toggledRef.current.has(faq.key);
                  updateRow(index, {
                    answer,
                    ...(empty ? { enabled: false } : {}),
                    ...(turnOn ? { enabled: true } : {}),
                  });
                }}
                value={faq.answer}
              />
              {answerEmpty ? (
                <p className="text-meta">{copy.emptyAnswer}</p>
              ) : null}
            </div>
          </AiSection>
        );
      })}
      <Button
        disabled={rows.length >= 40}
        onClick={() =>
          setRows((current) => [
            ...current,
            {
              key: `new-${++newFaqKey}`,
              id: null,
              question: copy.newQuestion,
              answer: '',
              enabled: false,
            },
          ])
        }
        type="button"
        variant="secondary"
        iconLeft={Plus}
      >
        {copy.add}
      </Button>
      <AiPageFooter
        dirty={dirty}
        onSave={save}
        saving={pending}
        text={updatedLabel}
      />
    </div>
  );
}
