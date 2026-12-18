// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageContainer } from './page-container';

describe('PageContainer', () => {
  it('caps form pages at 960px without centering them', () => {
    render(
      <PageContainer width="form">
        <p>Form</p>
      </PageContainer>,
    );

    const container = screen.getByText('Form').parentElement;

    expect(container?.className).toContain('w-full');
    expect(container?.className).toContain('max-w-240');
    expect(container?.className).not.toContain('mx-auto');
  });

  it('keeps full-width pages uncapped', () => {
    render(
      <PageContainer width="full">
        <p>List</p>
      </PageContainer>,
    );

    const container = screen.getByText('List').parentElement;

    expect(container?.className).toContain('w-full');
    expect(container?.className).not.toContain('max-w-240');
  });
});
