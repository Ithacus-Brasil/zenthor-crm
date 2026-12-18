import type { ReactNode } from 'react';

type ForceStateProps = {
  children: ReactNode;
  state: 'hover' | 'active' | 'focus';
};

export function ForceState({ children, state }: ForceStateProps) {
  return <div data-force-state={state}>{children}</div>;
}
