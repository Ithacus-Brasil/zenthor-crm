'use client';

import { useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import Link from 'next/link';
import { importContactsAction } from '@/app/(app)/contatos/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { parseCsv, suggestContactHeaderMapping } from '@/lib/contacts/csv';
import type {
  ContactImportError,
  ContactImportField,
  ContactImportRow,
  CsvHeaderMapping,
  ParsedCsv,
} from '@/lib/contacts/csv';
import {
  buildContactImportPreview,
  contactImportFields,
} from '@/lib/contacts/csv';
import { ptBR } from '@/lib/i18n/pt-BR';
import { cn } from '@/lib/utils';

type ImportResult = {
  created: number;
  updated: number;
  errors: ContactImportError[];
  error?: string;
};

const maxFileBytes = 5 * 1024 * 1024;
const maxRows = 10_000;
const importRequestRows = 250;
const importRequestBytes = 700_000;

function importRequests(rows: ContactImportRow[]) {
  const encoder = new TextEncoder();
  const requests: ContactImportRow[][] = [];
  let current: ContactImportRow[] = [];
  let currentBytes = 0;

  for (const row of rows) {
    const rowBytes = encoder.encode(JSON.stringify(row)).length + 1;
    if (
      current.length > 0 &&
      (current.length >= importRequestRows ||
        currentBytes + rowBytes > importRequestBytes)
    ) {
      requests.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(row);
    currentBytes += rowBytes;
  }
  if (current.length > 0) requests.push(current);

  return requests;
}

function initialMapping(): CsvHeaderMapping {
  return Object.fromEntries(
    contactImportFields.map((field) => [field, '']),
  ) as CsvHeaderMapping;
}

function displayField(field: string) {
  if (field in ptBR.contacts.import.fields) {
    return ptBR.contacts.import.fields[
      field as keyof typeof ptBR.contacts.import.fields
    ];
  }

  return field;
}

function importErrors(
  invalidPhoneRows: number[],
  errors: ContactImportError[],
) {
  return [
    ...invalidPhoneRows.map((row) => ({
      row,
      field: 'phone',
      message: ptBR.contacts.import.invalidPhoneMessage,
    })),
    ...errors,
  ];
}

function ImportErrorsTable({ errors }: { errors: ContactImportError[] }) {
  if (errors.length === 0) return null;

  return (
    <Card>
      <CardContent>
        <h2 className="mb-2 text-label font-semibold text-marinho">
          {ptBR.contacts.import.errorsTitle}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr className="border-b border-fio text-left">
                <th className="px-2 py-2 font-semibold">
                  {ptBR.contacts.import.errorColumns.row}
                </th>
                <th className="px-2 py-2 font-semibold">
                  {ptBR.contacts.import.errorColumns.field}
                </th>
                <th className="px-2 py-2 font-semibold">
                  {ptBR.contacts.import.errorColumns.message}
                </th>
              </tr>
            </thead>
            <tbody>
              {errors.map((error, index) => (
                <tr
                  className="border-b border-fio/70"
                  key={`${error.row}-${error.field}-${index}`}
                >
                  <td className="px-2 py-2">{error.row}</td>
                  <td className="px-2 py-2">{displayField(error.field)}</td>
                  <td className="px-2 py-2">{error.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function ImportContactsForm() {
  const [csv, setCsv] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<CsvHeaderMapping>(initialMapping);
  const [fileError, setFileError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const preview = useMemo(
    () =>
      csv
        ? buildContactImportPreview(csv.rows, mapping, csv.rowNumbers)
        : {
            invalidPhoneRows: [],
            previewRows: [],
            rows: [],
            totalRows: 0,
          },
    [csv, mapping],
  );
  const mappedFields = contactImportFields.filter(
    (field) => mapping[field] !== '',
  );
  const errors = importErrors(preview.invalidPhoneRows, result?.errors ?? []);
  const canImport =
    csv !== null &&
    mapping.phone !== '' &&
    preview.rows.length > 0 &&
    !isImporting &&
    result === null;

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    setCsv(null);
    setMapping(initialMapping());
    setResult(null);
    setFileError('');

    if (!file) return;
    if (!file.name.toLocaleLowerCase('pt-BR').endsWith('.csv')) {
      setFileError(ptBR.contacts.import.fileType);
      return;
    }
    if (file.size > maxFileBytes) {
      setFileError(ptBR.contacts.import.fileTooLarge);
      return;
    }

    try {
      const parsed = parseCsv(await file.text());
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setFileError(ptBR.contacts.import.fileEmpty);
        return;
      }
      if (parsed.rows.length > maxRows) {
        setFileError(ptBR.contacts.import.fileTooManyRows);
        return;
      }

      setCsv(parsed);
      setMapping(suggestContactHeaderMapping(parsed.headers));
    } catch {
      setFileError(ptBR.contacts.import.parseError);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canImport) return;

    setIsImporting(true);
    setResult(null);
    const total: ImportResult = {
      created: 0,
      updated: 0,
      errors: [],
    };
    try {
      for (const request of importRequests(preview.rows)) {
        const response = await importContactsAction(request);
        total.created += response.created;
        total.updated += response.updated;
        total.errors.push(...response.errors);
        if (response.error) {
          total.error = response.error;
          break;
        }
      }
      setResult(total);
    } catch {
      setResult({ ...total, error: ptBR.contacts.import.actionError });
    } finally {
      setIsImporting(false);
    }
  }

  function updateMapping(field: ContactImportField, value: string) {
    setMapping((current) => ({
      ...current,
      [field]: value === 'none' ? '' : value,
    }));
    setResult(null);
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>{ptBR.contacts.import.fileLabel}</CardTitle>
          <p className="text-meta text-texto2">
            {ptBR.contacts.import.fileHint}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field
            label={ptBR.contacts.import.selectFile}
            nativeRequired={false}
            required
          >
            <input
              accept=".csv,text/csv"
              className="input-control w-full rounded-control border border-fio bg-branco px-3 py-2 text-body text-marinho file:mr-3 file:rounded-control file:border-0 file:bg-faixa file:px-3 file:py-1.5 file:text-label file:font-medium file:text-marinho"
              onChange={handleFileChange}
              type="file"
            />
          </Field>
          {fileError ? (
            <p className="text-meta text-alerta" role="alert">
              {fileError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {csv ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{ptBR.contacts.import.mappingTitle}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              {contactImportFields.map((field) => (
                <Field
                  key={field}
                  label={ptBR.contacts.import.fields[field]}
                  required={field === 'phone'}
                >
                  <Select
                    onValueChange={(value) => updateMapping(field, value)}
                    value={mapping[field] || 'none'}
                  >
                    <SelectTrigger
                      aria-label={ptBR.contacts.import.fields[field]}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {ptBR.contacts.import.notMapped}
                      </SelectItem>
                      {csv.headers.map((header, index) => (
                        <SelectItem
                          key={`${index}-${header}`}
                          value={String(index)}
                        >
                          {`${index + 1}: ${header || ptBR.contacts.import.blankHeader}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ))}
            </CardContent>
          </Card>

          {mapping.phone === '' ? (
            <p className="text-meta text-alerta" role="alert">
              {ptBR.contacts.import.phoneRequired}
            </p>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>{ptBR.contacts.import.previewTitle}</CardTitle>
              <p className="text-meta text-texto2">
                {ptBR.contacts.import.previewCount(
                  preview.previewRows.length,
                  preview.totalRows,
                )}
              </p>
              {preview.invalidPhoneRows.length > 0 ? (
                <p className="text-meta text-alerta" role="status">
                  {ptBR.contacts.import.invalidPhoneCount(
                    preview.invalidPhoneRows.length,
                  )}
                </p>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {preview.previewRows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-meta">
                    <thead>
                      <tr className="border-b border-fio text-left">
                        <th className="px-2 py-2 font-semibold">
                          {ptBR.contacts.import.fields.row}
                        </th>
                        {mappedFields.map((field) => (
                          <th className="px-2 py-2 font-semibold" key={field}>
                            {ptBR.contacts.import.fields[field]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.previewRows.map((row) => (
                        <tr
                          className={cn(
                            'border-b border-fio/70 text-marinho',
                            !row.phoneIsValid && 'bg-alerta-fundo text-alerta',
                          )}
                          key={row.row}
                        >
                          <td className="px-2 py-2">{row.row}</td>
                          {mappedFields.map((field) => (
                            <td className="max-w-64 px-2 py-2" key={field}>
                              {row.fields[field] ?? '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-meta text-texto2">
                  {ptBR.contacts.import.noPreviewRows}
                </p>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      <ImportErrorsTable errors={errors} />

      {result ? (
        <Card>
          <CardContent className="space-y-3">
            {result.error ? (
              <p className="text-meta text-alerta" role="alert">
                {result.error}
              </p>
            ) : null}
            <p className="text-body text-marinho" role="status">
              {ptBR.contacts.import.resultSummary(
                result.created,
                result.updated,
                errors.length,
              )}
            </p>
            <Link
              className="inline-flex rounded-sm text-label font-medium text-marinho underline-offset-4 hover:underline focus-visible:outline-none focus-visible:shadow-focus"
              href="/contatos"
            >
              {ptBR.contacts.import.backToContacts}
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!canImport} type="submit">
          {isImporting
            ? ptBR.contacts.import.pending
            : ptBR.contacts.import.submit}
        </Button>
        {csv && preview.rows.length === 0 ? (
          <p className="text-meta text-texto2">
            {ptBR.contacts.import.noValidRows}
          </p>
        ) : null}
      </div>
    </form>
  );
}
