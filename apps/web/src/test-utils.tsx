import { createElement } from 'react';
import type { ReactNode } from 'react';
import { render as baseRender } from '@testing-library/react';
import type { RenderOptions } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';

type TestWrapperProps = {
  children: ReactNode;
};

function render(ui: ReactNode, options?: RenderOptions) {
  const UserWrapper = options?.wrapper;
  const renderOptions = { ...options };
  delete renderOptions.wrapper;

  function TestWrapper({ children }: TestWrapperProps) {
    return (
      <TooltipProvider>
        {UserWrapper ? createElement(UserWrapper, null, children) : children}
      </TooltipProvider>
    );
  }

  return baseRender(ui, { ...renderOptions, wrapper: TestWrapper });
}

export * from '@testing-library/react';
export { render };
