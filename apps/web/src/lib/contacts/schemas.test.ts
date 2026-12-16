import { describe, expect, it } from 'vitest';
import {
  contactOriginalSchema,
  createContactSchema,
  contactEditSchema,
} from './schemas';

const uuid = '550e8400-e29b-41d4-a716-446655440000';

describe('contact schemas', () => {
  it('normalizes Brazilian phone numbers and empty optional fields', () => {
    const result = createContactSchema.parse({
      name: ' Maria ',
      phone: '(62) 99999-0000',
      city: ' Goiânia ',
      model_interest_id: 'none',
      source_type: 'nets',
      source_detail_id: uuid,
      notes: '',
      opt_out: false,
      stage_id: 'none',
      assignee_id: 'none',
      tags: [uuid],
    });

    expect(result).toEqual({
      name: 'Maria',
      phone: '+5562999990000',
      city: 'Goiânia',
      model_interest_id: null,
      source_type: 'nets',
      source_detail_id: uuid,
      notes: null,
      opt_out: false,
      stage_id: null,
      assignee_id: 'none',
      tags: [uuid],
    });
  });

  it('rejects an invalid phone number', () => {
    const result = contactEditSchema.safeParse({
      phone: '123',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'Informe um telefone válido.',
      );
    }
  });

  it('accepts a name without a phone number', () => {
    const result = createContactSchema.parse({ name: 'Ana' });

    expect(result.name).toBe('Ana');
    expect(result.phone).toBeNull();
  });

  it('accepts a phone number without a name', () => {
    const result = createContactSchema.parse({ phone: '(62) 99999-0000' });

    expect(result.name).toBeNull();
    expect(result.phone).toBe('+5562999990000');
  });

  it('requires a name or phone on create and edit', () => {
    const createResult = createContactSchema.safeParse({});
    const editResult = contactEditSchema.safeParse({});
    const expectedIssues = [
      {
        path: ['name'],
        message: 'Informe o nome ou o telefone.',
      },
      {
        path: ['phone'],
        message: 'Informe o nome ou o telefone.',
      },
    ];

    expect(createResult.success).toBe(false);
    if (!createResult.success) {
      expect(
        createResult.error.issues.map(({ path, message }) => ({
          path,
          message,
        })),
      ).toEqual(expectedIssues);
    }

    expect(editResult.success).toBe(false);
    if (!editResult.success) {
      expect(
        editResult.error.issues.map(({ path, message }) => ({
          path,
          message,
        })),
      ).toEqual(expectedIssues);
    }
  });

  it('requires a source type when a source detail is selected', () => {
    const result = contactEditSchema.safeParse({
      phone: '+5562999990000',
      source_detail_id: uuid,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'Selecione a origem antes do detalhe.',
      );
    }
  });

  it('accepts the empty-select sentinel for optional source values', () => {
    const result = contactEditSchema.parse({
      phone: '+5562999990000',
      source_type: 'none',
      source_detail_id: 'none',
    });

    expect(result.source_type).toBeNull();
    expect(result.source_detail_id).toBeNull();
  });

  it('rejects missing edit snapshots', () => {
    expect(contactOriginalSchema.safeParse({}).success).toBe(false);
  });
});
