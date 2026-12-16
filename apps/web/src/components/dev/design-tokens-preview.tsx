'use client';

import { useEffect, useState } from 'react';
import { ComponentGallery } from '@/components/dev/component-gallery';

const colors = [
  { label: 'Marinho', name: 'marinho', token: '--color-marinho' },
  { label: 'Verde', name: 'verde', token: '--color-verde' },
  { label: 'Texto secundário', name: 'texto2', token: '--color-texto2' },
  { label: 'Fio', name: 'fio', token: '--color-fio' },
  { label: 'Fundo', name: 'fundo', token: '--color-fundo' },
  { label: 'Faixa', name: 'faixa', token: '--color-faixa' },
  { label: 'Branco', name: 'branco', token: '--color-branco' },
  { label: 'Alerta', name: 'alerta', token: '--color-alerta' },
  { label: 'Atenção', name: 'atencao', token: '--color-atencao' },
  { label: 'Branco padrão', name: 'white', token: '--color-white' },
  { label: 'Preto', name: 'black', token: '--color-black' },
  {
    label: 'Transparente',
    name: 'transparent',
    token: '--color-transparent',
  },
  { label: 'Cor atual', name: 'current', token: '--color-current' },
  { label: 'Fundo do modal', name: 'backdrop', token: '--color-backdrop' },
];

const typeScale = [
  {
    detail: '24 px · peso 700 · entrelinha 120%',
    label: 'Título da página',
    sample: 'Título principal',
    utility: 'text-page-title',
  },
  {
    detail: '15 px · peso 600 · entrelinha 135%',
    label: 'Título de seção',
    sample: 'Título de seção',
    utility: 'text-section-title',
  },
  {
    detail: '14 px · peso 400 · entrelinha 135%',
    label: 'Texto de corpo',
    sample: 'Texto para leitura contínua',
    utility: 'text-body',
  },
  {
    detail: '14 px · peso 500 · entrelinha 135%',
    label: 'Rótulo',
    sample: 'Nome do campo',
    utility: 'text-label',
  },
  {
    detail: '12 px · peso 400 · entrelinha 135%',
    label: 'Metadados',
    sample: 'Informação complementar',
    utility: 'text-meta',
  },
  {
    detail: '32 px · peso 700 · entrelinha 115%',
    label: 'Indicador (KPI)',
    sample: '32',
    utility: 'text-kpi',
  },
];

const radii = [
  {
    label: 'Cartão',
    token: '--radius-card',
    utility: 'rounded-card',
  },
  {
    label: 'Cartão de lead',
    token: '--radius-leadcard',
    utility: 'rounded-leadcard',
  },
  {
    label: 'Controle',
    token: '--radius-control',
    utility: 'rounded-control',
  },
  { label: 'Etiqueta', token: '--radius-tag', utility: 'rounded-tag' },
  { label: 'Modal', token: '--radius-modal', utility: 'rounded-modal' },
];

export function DesignTokensPreview() {
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    let frameId: number;
    let attempts = 0;
    let cancelled = false;

    const readValues = () => {
      if (cancelled) return;

      const styles = getComputedStyle(document.documentElement);
      const entries = [...colors, ...radii].map(
        ({ token }) => [token, styles.getPropertyValue(token).trim()] as const,
      );
      const nextValues = Object.fromEntries(entries);

      if (entries.every(([, value]) => value.length > 0) || attempts >= 60) {
        setValues(nextValues);
        return;
      }

      attempts += 1;
      frameId = requestAnimationFrame(readValues);
    };

    frameId = requestAnimationFrame(readValues);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-10" data-ui-gallery>
      <header className="space-y-2">
        <h1 className="text-page-title">Galeria de componentes</h1>
        <p className="text-meta">Primitivos, estados e tokens da interface.</p>
      </header>

      <ComponentGallery />

      <section aria-labelledby="design-colors" className="space-y-4">
        <h2 className="text-section-title" id="design-colors">
          Cores · §1.2
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {colors.map((color) => (
            <article
              className="rounded-card border border-fio bg-branco p-3"
              key={color.token}
            >
              <div
                aria-hidden="true"
                className="h-16 rounded-control border border-fio"
                style={{
                  backgroundColor: `var(${color.token})`,
                  color: 'var(--color-marinho)',
                }}
              />
              <p className="mt-3 text-label">{color.label}</p>
              <p className="text-meta">
                <code>{color.name}</code>
              </p>
              <code className="text-meta">{values[color.token] ?? '—'}</code>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="design-typography" className="space-y-4">
        <h2 className="text-section-title" id="design-typography">
          Tipografia · §1.5
        </h2>
        <div className="space-y-4 rounded-card border border-fio bg-branco p-5">
          {typeScale.map((sample) => (
            <div
              className="grid gap-2 border-b border-fio pb-3 last:border-0 last:pb-0 sm:grid-cols-[12rem_1fr]"
              key={sample.utility}
            >
              <div>
                <p className="text-label">{sample.label}</p>
                <p className="text-meta">{sample.detail}</p>
              </div>
              <p className={sample.utility}>{sample.sample}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="design-radii" className="space-y-4">
        <h2 className="text-section-title" id="design-radii">
          Raios · §1.6
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {radii.map((radius) => (
            <article
              className="rounded-card border border-fio bg-branco p-3"
              key={radius.token}
            >
              <div
                aria-hidden="true"
                className={`h-16 border border-fio bg-faixa ${radius.utility}`}
              />
              <p className="mt-3 text-label">{radius.label}</p>
              <code className="text-meta">{values[radius.token] ?? '—'}</code>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="design-elevation" className="space-y-4">
        <h2 className="text-section-title" id="design-elevation">
          Elevação · §1.6
        </h2>
        <div className="grid gap-6 sm:grid-cols-2">
          <article className="space-y-3 rounded-card border border-fio bg-branco p-4">
            <div className="h-20 rounded-card bg-branco shadow-floating" />
            <p className="text-label">Sombra flutuante</p>
            <code className="text-meta">shadow-floating</code>
          </article>
          <article className="space-y-3 rounded-card border border-fio bg-branco p-4">
            <div className="relative h-20 overflow-hidden rounded-card bg-faixa">
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-backdrop"
              />
              <p className="relative p-3 text-label text-branco">
                Prévia do fundo do modal
              </p>
            </div>
            <p className="text-label">Fundo do modal</p>
            <code className="text-meta">
              {values['--color-backdrop'] ?? '—'}
            </code>
          </article>
        </div>
      </section>
    </div>
  );
}
