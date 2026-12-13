// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpeningHours } from '@zenthor/core';
import { AgendaGrid } from './agenda-grid';
import type { AgendaPageData } from '@/lib/agenda/page-data';

afterEach(() => {
  cleanup();
});

const hours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];

const data = {
  holidays: [],
  hours,
  state: { date: '2026-12-14', seller: 'todos', view: 'month' },
  visits: [],
} as unknown as AgendaPageData;

describe('AgendaGrid month actions', () => {
  it('reveals add-visit actions on hover or focus while keeping them focusable', () => {
    render(
      <AgendaGrid
        data={data}
        onJumpToDay={vi.fn()}
        onOpenVisit={vi.fn()}
        onSchedule={vi.fn()}
      />,
    );

    const addButton = screen.getByRole('button', {
      name: 'Agendar visita em Seg 14',
    });
    expect(addButton.className).toContain('opacity-0');
    expect(addButton.className).toContain('group-hover:opacity-100');
    expect(addButton.className).toContain('group-focus-within:opacity-100');
    expect(addButton.className).toContain('focus-visible:opacity-100');

    addButton.focus();
    expect(document.activeElement).toBe(addButton);
  });
});
