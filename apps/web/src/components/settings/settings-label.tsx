import type { ComponentProps } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type SettingsLabelProps = ComponentProps<typeof Label>;

export function SettingsLabel({ className, ...props }: SettingsLabelProps) {
  return (
    <Label
      className={cn('text-size-label font-medium text-marinho', className)}
      {...props}
    />
  );
}
