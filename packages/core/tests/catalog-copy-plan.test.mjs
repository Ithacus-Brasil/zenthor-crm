import { describe, expect, it } from 'vitest';

import {
  COPY_TABLE_SPECS,
  planCatalogCopy,
  planTableRows,
} from '../../../scripts/catalog-copy-plan.mjs';

function emptyTables() {
  return Object.fromEntries(COPY_TABLE_SPECS.map(({ name }) => [name, []]));
}

describe('catalog copy planning', () => {
  it('matches migration-seeded rows by natural key and preserves target IDs', () => {
    const sourceRowsByTable = emptyTables();
    const targetRowsByTable = emptyTables();
    sourceRowsByTable.pipeline_stages = [
      {
        id: 'source-stage',
        system_kind: 'new',
        label: 'Entrada',
        active: true,
      },
    ];
    targetRowsByTable.pipeline_stages = [
      {
        id: 'target-stage',
        system_kind: 'new',
        label: 'Novo',
        active: true,
      },
    ];

    const plan = planCatalogCopy({ sourceRowsByTable, targetRowsByTable });
    const stagePlan = plan.plans.find(({ name }) => name === 'pipeline_stages');

    expect(stagePlan.rows[0].operation).toBe('update');
    expect(stagePlan.rows[0].values.id).toBe('target-stage');
    expect(plan.idMaps.get('pipeline_stages').get('source-stage')).toBe(
      'target-stage',
    );
  });

  it('remaps foreign keys through the source-to-target ID map', () => {
    const parentIds = new Map([['source-parent', 'target-parent']]);
    const childPlan = planTableRows({
      spec: {
        name: 'children',
        primaryKey: ['id'],
        foreignKeys: { parent_id: 'parents' },
      },
      sourceRows: [
        { id: 'child', parent_id: 'source-parent', label: 'Copied' },
      ],
      targetRows: [],
      idMaps: new Map([['parents', parentIds]]),
    });

    expect(childPlan.rows[0].values.parent_id).toBe('target-parent');
  });

  it('remaps quick-reply media ID arrays', () => {
    const plan = planTableRows({
      spec: COPY_TABLE_SPECS.find(({ name }) => name === 'quick_replies'),
      sourceRows: [
        {
          id: 'reply',
          shortcut: 'catalog',
          media_ids: ['source-media'],
        },
      ],
      targetRows: [],
      idMaps: new Map([
        ['product_media', new Map([['source-media', 'target-media']])],
      ]),
    });

    expect(plan.rows[0].values.media_ids).toEqual(['target-media']);
  });

  it('zeroes new stock and preserves existing stock during updates', () => {
    const spec = COPY_TABLE_SPECS.find(
      ({ name }) => name === 'product_variants',
    );
    const plan = planTableRows({
      spec,
      sourceRows: [
        {
          id: 'existing',
          product_id: 'product',
          color: 'Blue',
          quantity: 12,
        },
        {
          id: 'new',
          product_id: 'product',
          color: 'Red',
          quantity: 5,
        },
      ],
      targetRows: [
        {
          id: 'existing',
          product_id: 'product',
          color: 'Black',
          quantity: 4,
        },
      ],
      idMaps: new Map([['products', new Map([['product', 'product']])]]),
    });

    expect(plan.rows[0].operation).toBe('update');
    expect(plan.rows[0].values.quantity).toBe(4);
    expect(plan.rows[1].operation).toBe('insert');
    expect(plan.rows[1].values.quantity).toBe(0);
  });

  it('excludes and reports demo rows without mapping their IDs', () => {
    const plan = planTableRows({
      spec: COPY_TABLE_SPECS.find(({ name }) => name === 'products'),
      sourceRows: [
        { id: 'demo-product', is_demo: true, name: 'Demo' },
        { id: 'real-product', is_demo: false, name: 'Real' },
      ],
      targetRows: [],
    });

    expect(plan.counts).toEqual({
      insert: 1,
      update: 0,
      skip: 1,
      delete: 0,
      demoExcluded: 1,
    });
    expect(plan.idMap.has('demo-product')).toBe(false);
  });

  it('preserves existing AI switches but copies the price-answer setting', () => {
    const sourceRowsByTable = emptyTables();
    const targetRowsByTable = emptyTables();
    sourceRowsByTable.ai_settings = [
      {
        id: 1,
        enabled: true,
        handoff_on_qualified: true,
        can_state_prices: false,
        updated_by: null,
      },
    ];
    targetRowsByTable.ai_settings = [
      {
        id: 1,
        enabled: false,
        handoff_on_qualified: false,
        can_state_prices: true,
        updated_by: null,
      },
    ];

    const plan = planCatalogCopy({ sourceRowsByTable, targetRowsByTable });
    const settingsPlan = plan.plans.find(({ name }) => name === 'ai_settings');

    expect(settingsPlan.rows[0].values.enabled).toBe(false);
    expect(settingsPlan.rows[0].values.handoff_on_qualified).toBe(false);
    expect(settingsPlan.rows[0].values.can_state_prices).toBe(false);
  });

  it('sets protected AI switches false for a new settings row', () => {
    const plan = planTableRows({
      spec: COPY_TABLE_SPECS.find(({ name }) => name === 'ai_settings'),
      sourceRows: [
        {
          id: 1,
          enabled: true,
          handoff_on_qualified: true,
          can_state_prices: false,
        },
      ],
      targetRows: [],
    });

    expect(plan.rows[0].values.enabled).toBe(false);
    expect(plan.rows[0].values.handoff_on_qualified).toBe(false);
    expect(plan.rows[0].values.can_state_prices).toBe(false);
  });

  it('nulls missing user references and disables new AI-send switches', () => {
    const plan = planTableRows({
      spec: COPY_TABLE_SPECS.find(({ name }) => name === 'saved_files'),
      sourceRows: [
        {
          id: 'file',
          product_id: null,
          created_by: 'staging-user',
          ai_can_send: true,
        },
      ],
      targetRows: [],
      idMaps: new Map([['products', new Map()]]),
      targetProfileIds: new Set(),
    });

    expect(plan.rows[0].values.created_by).toBeNull();
    expect(plan.rows[0].values.ai_can_send).toBe(false);
  });

  it('matches migration-seeded automation messages by code', () => {
    const sourceRowsByTable = emptyTables();
    const targetRowsByTable = emptyTables();
    sourceRowsByTable.automation_messages = [
      { code: 'M5', body: 'Source', enabled: true },
    ];
    targetRowsByTable.automation_messages = [
      { code: 'M5', body: 'Target', enabled: false },
    ];

    const plan = planCatalogCopy({ sourceRowsByTable, targetRowsByTable });
    const messagePlan = plan.plans.find(
      ({ name }) => name === 'automation_messages',
    );

    expect(messagePlan.rows[0].operation).toBe('update');
    expect(messagePlan.rows[0].values.code).toBe('M5');
    expect(messagePlan.rows[0].values.enabled).toBe(false);
  });

  it('adopts the target ID for a holiday with the same unique date', () => {
    const plan = planTableRows({
      spec: COPY_TABLE_SPECS.find(({ name }) => name === 'holidays'),
      sourceRows: [
        { id: 'source-holiday', date: '2027-01-01', label: 'New Year' },
      ],
      targetRows: [
        { id: 'target-holiday', date: '2027-01-01', label: 'Holiday' },
      ],
    });

    expect(plan.rows[0].operation).toBe('update');
    expect(plan.rows[0].values.id).toBe('target-holiday');
    expect(plan.idMap.get('source-holiday')).toBe('target-holiday');
  });

  it('adopts the target ID for a tag with the same case-folded name', () => {
    const plan = planTableRows({
      spec: COPY_TABLE_SPECS.find(({ name }) => name === 'tags'),
      sourceRows: [{ id: 'source-tag', name: 'Promoção', color: '#112233' }],
      targetRows: [{ id: 'target-tag', name: 'promoção', color: '#445566' }],
    });

    expect(plan.rows[0].operation).toBe('update');
    expect(plan.rows[0].values.id).toBe('target-tag');
    expect(plan.idMap.get('source-tag')).toBe('target-tag');
  });

  it('matches variants by remapped product ID and case-folded color', () => {
    const sourceRowsByTable = emptyTables();
    const targetRowsByTable = emptyTables();
    sourceRowsByTable.products = [
      { id: 'source-product', brand: 'Brand', model: 'Model', version: null },
    ];
    targetRowsByTable.products = [
      { id: 'target-product', brand: 'Brand', model: 'Model', version: null },
    ];
    sourceRowsByTable.product_variants = [
      {
        id: 'source-variant',
        product_id: 'source-product',
        color: 'Blue',
        quantity: 10,
      },
    ];
    targetRowsByTable.product_variants = [
      {
        id: 'target-variant',
        product_id: 'target-product',
        color: 'blue',
        quantity: 4,
      },
    ];

    const plan = planCatalogCopy({ sourceRowsByTable, targetRowsByTable });
    const variantPlan = plan.plans.find(
      ({ name }) => name === 'product_variants',
    );

    expect(variantPlan.rows[0].operation).toBe('update');
    expect(variantPlan.rows[0].values.color).toBe('Blue');
    expect(variantPlan.rows[0].values.id).toBe('target-variant');
    expect(variantPlan.rows[0].values.product_id).toBe('target-product');
    expect(variantPlan.rows[0].values.quantity).toBe(4);
  });

  it('mirrors FAQs by ID when positions shift and removes target-only rows', () => {
    const sourceRowsByTable = emptyTables();
    const targetRowsByTable = emptyTables();
    sourceRowsByTable.ai_faqs = [
      {
        id: 'faq-b',
        question: 'Second FAQ',
        answer: 'Updated answer',
        enabled: false,
        position: 1,
      },
      {
        id: 'faq-blank',
        question: 'Draft FAQ',
        answer: '',
        enabled: false,
        position: 2,
      },
    ];
    targetRowsByTable.ai_faqs = [
      {
        id: 'faq-a',
        question: 'Removed FAQ',
        answer: 'Old answer',
        enabled: true,
        position: 1,
      },
      {
        id: 'faq-b',
        question: 'Second FAQ',
        answer: 'Old answer',
        enabled: true,
        position: 2,
      },
    ];

    const plan = planCatalogCopy({ sourceRowsByTable, targetRowsByTable });
    const faqPlan = plan.plans.find(({ name }) => name === 'ai_faqs');
    const existingFaq = faqPlan.rows.find(
      ({ sourceRow }) => sourceRow.id === 'faq-b',
    );
    const blankFaq = faqPlan.rows.find(
      ({ sourceRow }) => sourceRow.id === 'faq-blank',
    );

    expect(existingFaq.operation).toBe('update');
    expect(existingFaq.values.position).toBe(1);
    expect(existingFaq.values.enabled).toBe(false);
    expect(blankFaq.operation).toBe('insert');
    expect(blankFaq.values.answer).toBe('');
    expect(blankFaq.values.enabled).toBe(false);
    expect(faqPlan.deletes.map(({ id }) => id)).toEqual(['faq-a']);
    expect(faqPlan.counts).toMatchObject({
      insert: 1,
      update: 1,
      delete: 1,
    });
  });

  it('mirrors editable AI rules but preserves system-rule switches', () => {
    const sourceRowsByTable = emptyTables();
    const targetRowsByTable = emptyTables();
    sourceRowsByTable.ai_rules = [
      {
        id: 'source-system',
        system_key: 'never-financing',
        kind: 'never',
        text: 'System rule',
        enabled: true,
        position: 1,
      },
      {
        id: 'editable-rule',
        system_key: null,
        kind: 'never',
        text: 'Updated editable rule',
        enabled: false,
        position: 1,
      },
    ];
    targetRowsByTable.ai_rules = [
      {
        id: 'target-system',
        system_key: 'never-financing',
        kind: 'never',
        text: 'Old system rule',
        enabled: false,
        position: 1,
      },
      {
        id: 'editable-rule',
        system_key: null,
        kind: 'never',
        text: 'Old editable rule',
        enabled: true,
        position: 4,
      },
      {
        id: 'removed-rule',
        system_key: null,
        kind: 'never',
        text: 'Target-only rule',
        enabled: true,
        position: 5,
      },
    ];

    const plan = planCatalogCopy({ sourceRowsByTable, targetRowsByTable });
    const rulesPlan = plan.plans.find(({ name }) => name === 'ai_rules');
    const systemRule = rulesPlan.rows.find(
      ({ sourceRow }) => sourceRow.id === 'source-system',
    );
    const editableRule = rulesPlan.rows.find(
      ({ sourceRow }) => sourceRow.id === 'editable-rule',
    );

    expect(systemRule.values.id).toBe('target-system');
    expect(systemRule.values.enabled).toBe(false);
    expect(editableRule.operation).toBe('update');
    expect(editableRule.values.enabled).toBe(false);
    expect(rulesPlan.deletes.map(({ id }) => id)).toEqual(['removed-rule']);
    expect(plan.idMaps.get('ai_rules').get('source-system')).toBe(
      'target-system',
    );
  });
});
