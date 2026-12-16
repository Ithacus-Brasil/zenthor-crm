import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PageContainerProps = {
  children: ReactNode;
  className?: string;
  width: 'full' | 'form';
};

export function PageContainer({
  children,
  className,
  width,
}: PageContainerProps) {
  return (
    <div
      className={cn(
        'w-full min-w-0',
        width === 'form' && 'max-w-240',
        className,
      )}
      data-width={width}
    >
      {children}
    </div>
  );
}
