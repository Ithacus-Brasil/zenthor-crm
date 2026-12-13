'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { saveAiFaqsAction } from '@/app/(app)/ia/actions';
import { AiPageHeader, AiPageFooter } from '@/components/ai/ai-page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import type { AiFaqRow, AiSettingsRow } from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';

let newFaqKey = 0;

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
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(savedRows) !== JSON.stringify(rows);

  function save() {
    setError(null);
    const payload = rows.map(({ id, question, answer, enabled }) => ({
      id,
      question,
      answer,
      enabled,
    }));
    startTransition(() => {
      void saveAiFaqsAction(payload).then((result) => {
        if ('error' in result) {
          setError(result.error);
          return;
        }
        setSavedRows(rows);
        router.refresh();
      });
    });
  }

  return (
    <div className="w-full max-w-[688px] space-y-6">
      <AiPageHeader
        description={ptBR.aiSettings.pages.faqs.description}
        dirty={dirty}
        enabled={settings.enabled}
        onSave={save}
        saving={pending}
        title={ptBR.aiSettings.pages.faqs.title}
      />
      {error ? (
        <Card
          className="border-alerta/20 bg-alerta/8 p-4 text-[13px] text-alerta"
          role="alert"
        >
          {error}
        </Card>
      ) : null}
      <div className="space-y-4">
        {rows.map((faq, index) => {
          const answerEmpty = faq.answer.trim() === '';
          return (
            <Card className="space-y-4 border-fio bg-branco p-5" key={faq.key}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <Label htmlFor={`ai-faq-question-${index}`}>
                    {ptBR.aiSettings.pages.faqs.question}
                  </Label>
                  <Input
                    id={`ai-faq-question-${index}`}
                    maxLength={200}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, question: event.target.value }
                            : item,
                        ),
                      )
                    }
                    value={faq.question}
                  />
                </div>
                <Button
                  aria-label={`${ptBR.aiSettings.pages.faqs.delete}: ${faq.question}`}
                  className="mt-6"
                  onClick={() =>
                    setRows((current) =>
                      current.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <Trash2 aria-hidden="true" size={16} />
                </Button>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`ai-faq-answer-${index}`}>
                  {ptBR.aiSettings.pages.faqs.answer}
                </Label>
                <Textarea
                  id={`ai-faq-answer-${index}`}
                  maxLength={1000}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? {
                              ...item,
                              answer: event.target.value,
                              enabled:
                                event.target.value.trim() === ''
                                  ? false
                                  : item.enabled,
                            }
                          : item,
                      ),
                    )
                  }
                  value={faq.answer}
                />
              </div>
              <label
                className="flex items-center justify-between gap-4 text-[13px] text-marinho"
                title={
                  answerEmpty
                    ? ptBR.aiSettings.pages.faqs.emptyAnswer
                    : undefined
                }
              >
                <span>{ptBR.aiSettings.pages.faqs.toggle}</span>
                <Toggle
                  aria-label={`${ptBR.aiSettings.pages.faqs.toggle}: ${faq.question}`}
                  checked={faq.enabled}
                  disabled={answerEmpty}
                  onCheckedChange={(enabled) =>
                    setRows((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, enabled } : item,
                      ),
                    )
                  }
                />
              </label>
              {answerEmpty ? (
                <p className="text-meta text-texto2">
                  {ptBR.aiSettings.pages.faqs.emptyAnswer}
                </p>
              ) : null}
            </Card>
          );
        })}
      </div>
      <Button
        disabled={rows.length >= 40}
        onClick={() =>
          setRows((current) => [
            ...current,
            {
              key: `new-${++newFaqKey}`,
              id: null,
              question: ptBR.aiSettings.pages.faqs.newQuestion,
              answer: '',
              enabled: false,
            },
          ])
        }
        type="button"
        variant="secondary"
      >
        <Plus aria-hidden="true" size={16} />
        {ptBR.aiSettings.pages.faqs.add}
      </Button>
      <AiPageFooter text={updatedLabel} />
    </div>
  );
}
