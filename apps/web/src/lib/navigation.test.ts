import { describe, expect, it } from 'vitest';
import { navItems, visibleNavItems } from './navigation';

describe('visibleNavItems', () => {
  it('shows eight items to a seller', () => {
    const items = visibleNavItems(['contacts.export']);

    expect(items).toHaveLength(8);
    expect(items.map(({ href }) => href)).not.toContain('/agente-ia');
    expect(items.map(({ href }) => href)).not.toContain('/configuracoes');
  });

  it('shows settings, but not Agente IA, to a manager', () => {
    const items = visibleNavItems(['templates.edit']);

    expect(items).toHaveLength(9);
    expect(items.map(({ href }) => href)).toContain('/configuracoes');
    expect(items.map(({ href }) => href)).not.toContain('/agente-ia');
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

    expect(items).toHaveLength(10);
    expect(items).toHaveLength(navItems.length);
  });
});
