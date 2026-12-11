import { describe, expect, it } from 'vitest';
import { canAccessSettingsTab, visibleSettingsTabs } from './navigation';

describe('visibleSettingsTabs', () => {
  it('shows Loja and Usuários to users managers', () => {
    const tabs = visibleSettingsTabs(['users.manage']);

    expect(tabs.map(({ href }) => href)).toEqual([
      '/configuracoes/loja',
      '/configuracoes/usuarios',
    ]);
  });

  it('shows Pipeline to users who can edit stages or settings', () => {
    expect(
      visibleSettingsTabs(['stages.edit']).map(({ href }) => href),
    ).toContain('/configuracoes/pipeline');
    expect(
      visibleSettingsTabs(['settings.edit']).map(({ href }) => href),
    ).toContain('/configuracoes/pipeline');
  });

  it('shows only tabs allowed by each permission', () => {
    expect(
      visibleSettingsTabs(['templates.edit']).map(({ href }) => href),
    ).toEqual(['/configuracoes/loja', '/configuracoes/etiquetas']);
    expect(
      visibleSettingsTabs(['settings.edit']).map(({ href }) => href),
    ).toEqual([
      '/configuracoes/loja',
      '/configuracoes/pipeline',
      '/configuracoes/motivos-de-perda',
      '/configuracoes/origens',
    ]);
  });

  it('shows WhatsApp only to users who can manage the connection', () => {
    expect(
      visibleSettingsTabs(['whatsapp.manage']).map(({ href }) => href),
    ).toEqual(['/configuracoes/loja', '/configuracoes/whatsapp']);
  });

  it('does not allow a page whose tab is hidden', () => {
    expect(
      canAccessSettingsTab('/configuracoes/usuarios', ['templates.edit']),
    ).toBe(false);
    expect(
      canAccessSettingsTab('/configuracoes/whatsapp', ['templates.edit']),
    ).toBe(false);
    expect(
      canAccessSettingsTab('/configuracoes/whatsapp', ['whatsapp.manage']),
    ).toBe(true);
    expect(canAccessSettingsTab('/configuracoes/loja', ['settings.edit'])).toBe(
      true,
    );
  });
});
