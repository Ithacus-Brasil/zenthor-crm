import { describe, expect, it } from 'vitest';
import {
  canAccessSettingsTab,
  visibleSettingsGroups,
  visibleSettingsTabs,
} from './navigation';

describe('visibleSettingsGroups', () => {
  it('hides settings pages when the user cannot access Ajustes', () => {
    expect(visibleSettingsGroups([])).toEqual([]);
  });

  it('groups visible pages and hides empty groups', () => {
    const groups = visibleSettingsGroups(['users.manage']);

    expect(groups.map(({ label }) => label)).toEqual(['GERAL']);
    expect(groups[0]?.items.map(({ href }) => href)).toEqual([
      '/ajustes/loja',
      '/ajustes/usuarios',
    ]);
  });

  it('shows Etapas do funil to users who can edit stages or settings', () => {
    expect(
      visibleSettingsTabs(['stages.edit']).map(({ href }) => href),
    ).toContain('/ajustes/pipeline');
    expect(
      visibleSettingsTabs(['settings.edit']).map(({ href }) => href),
    ).toContain('/ajustes/pipeline');
  });

  it('shows only pages allowed by each permission', () => {
    expect(
      visibleSettingsTabs(['templates.edit']).map(({ href }) => href),
    ).toEqual([
      '/ajustes/loja',
      '/ajustes/etiquetas',
      '/ajustes/respostas-rapidas',
      '/ajustes/mensagens-automaticas',
    ]);
    expect(
      visibleSettingsTabs(['settings.edit']).map(({ href }) => href),
    ).toEqual([
      '/ajustes/loja',
      '/ajustes/pipeline',
      '/ajustes/motivos-de-perda',
      '/ajustes/origens',
    ]);
  });

  it('shows WhatsApp to users who can manage the connection', () => {
    expect(
      visibleSettingsTabs(['whatsapp.manage']).map(({ href }) => href),
    ).toEqual(['/ajustes/whatsapp', '/ajustes/loja', '/ajustes/sistema']);
  });

  it('shows Sistema above Custos to users who can manage WhatsApp', () => {
    const permissions = ['whatsapp.manage', 'costs.manage'];
    const systemGroup = visibleSettingsGroups(permissions).find(
      ({ label }) => label === 'SISTEMA',
    );

    expect(systemGroup?.items.map(({ href }) => href)).toEqual([
      '/ajustes/sistema',
      '/ajustes/custos',
    ]);
    expect(canAccessSettingsTab('/ajustes/sistema', ['whatsapp.manage'])).toBe(
      true,
    );
    expect(canAccessSettingsTab('/ajustes/sistema', ['costs.manage'])).toBe(
      false,
    );
  });

  it('allows system.manage to access Sistema and nested user profile settings', () => {
    expect(
      visibleSettingsTabs(['system.manage']).map(({ href }) => href),
    ).toEqual(['/ajustes/loja', '/ajustes/sistema']);
    expect(canAccessSettingsTab('/ajustes/sistema', ['system.manage'])).toBe(
      true,
    );
    expect(
      canAccessSettingsTab('/ajustes/usuarios/perfis', ['users.manage']),
    ).toBe(true);
  });

  it('shows CRM costs only to users with costs.manage in Sistema', () => {
    const systemGroup = visibleSettingsGroups(['costs.manage']).find(
      ({ label }) => label === 'SISTEMA',
    );

    expect(systemGroup?.items.map(({ href }) => href)).toEqual([
      '/ajustes/custos',
    ]);
    expect(canAccessSettingsTab('/ajustes/custos', ['costs.manage'])).toBe(
      true,
    );
    expect(canAccessSettingsTab('/ajustes/custos', ['settings.edit'])).toBe(
      false,
    );
  });

  it('does not allow a page whose tab is hidden', () => {
    expect(canAccessSettingsTab('/ajustes/usuarios', ['templates.edit'])).toBe(
      false,
    );
    expect(
      canAccessSettingsTab('/ajustes/mensagens-automaticas', [
        'templates.edit',
      ]),
    ).toBe(true);
    expect(
      canAccessSettingsTab('/ajustes/mensagens-automaticas', ['settings.edit']),
    ).toBe(false);
    expect(canAccessSettingsTab('/ajustes/whatsapp', ['templates.edit'])).toBe(
      false,
    );
    expect(canAccessSettingsTab('/ajustes/whatsapp', ['whatsapp.manage'])).toBe(
      true,
    );
    expect(canAccessSettingsTab('/ajustes/sistema', ['whatsapp.manage'])).toBe(
      true,
    );
    expect(canAccessSettingsTab('/ajustes/sistema', ['settings.edit'])).toBe(
      false,
    );
    expect(canAccessSettingsTab('/ajustes/loja', ['settings.edit'])).toBe(true);
  });
});
