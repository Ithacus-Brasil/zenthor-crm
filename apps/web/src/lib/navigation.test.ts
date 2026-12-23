import { describe, expect, it } from 'vitest';
import { navItems, visibleNavItems } from './navigation';
import { settingsNavGroups } from './settings/navigation-data';

describe('visibleNavItems', () => {
  it('uses a distinct icon for Tarefas and Agenda', () => {
    const tarefas = navItems.find(({ href }) => href === '/tarefas');
    const agenda = navItems.find(({ href }) => href === '/agenda');

    expect(tarefas?.icon).not.toBe(agenda?.icon);
  });

  it('shows seven items to a seller', () => {
    const items = visibleNavItems(['contacts.export']);

    expect(items).toHaveLength(7);
    expect(items.map(({ href }) => href)).not.toContain('/ia');
    expect(items.map(({ href }) => href)).not.toContain('/ajustes');
  });

  it('shows eight items including Ajustes, but not IA, to a manager', () => {
    const items = visibleNavItems(['templates.edit']);

    expect(items).toHaveLength(8);
    expect(items.map(({ href }) => href)).toContain('/ajustes');
    expect(items.map(({ href }) => href)).not.toContain('/ia');
  });

  it('shows every item to an admin', () => {
    const items = visibleNavItems([
      'ai.configure',
      'settings.edit',
      'users.manage',
      'stages.edit',
      'templates.edit',
      'targets.edit',
    ]);

    expect(items).toHaveLength(9);
    expect(items).toHaveLength(navItems.length);
  });

  it('shows Ajustes to users who can manage WhatsApp', () => {
    expect(
      visibleNavItems(['whatsapp.manage']).map(({ href }) => href),
    ).toContain('/ajustes');
  });

  it('derives Ajustes permissions from settings tabs, including system.manage', () => {
    const settings = navItems.find(({ href }) => href === '/ajustes');
    const settingsPermissions = [
      ...new Set(
        settingsNavGroups.flatMap(({ items }) =>
          items.flatMap(({ anyOf }) => anyOf ?? []),
        ),
      ),
    ];

    expect(settings?.anyOf).toEqual(settingsPermissions);
    expect(settings?.anyOf).toContain('system.manage');
    expect(
      visibleNavItems(['system.manage']).map(({ href }) => href),
    ).toContain('/ajustes');
  });
});
