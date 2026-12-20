import type { ComponentProps, ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type AiSectionProps = Omit<ComponentProps<'div'>, 'title'> & {
  action?: ReactNode;
  description?: ReactNode;
  title?: ReactNode;
  titleId?: string;
};

/** White IA settings card: 15px title, 12px description, 20 × 18 padding. */
export function AiSection({
  action,
  children,
  className,
  description,
  title,
  titleId,
  ...props
}: AiSectionProps) {
  return (
    <Card className={cn('px-5 py-4.5', className)} {...props}>
      {title || description || action ? (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            {title ? (
              <h2
                className="text-size-card-subtitle font-semibold text-marinho"
                id={titleId}
              >
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-1 text-size-caption text-texto2">
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </Card>
  );
}

/** Classes for one divided row inside an AiSection (13px text, control on the right). */
export const aiSectionRowClass =
  'flex min-h-11 items-center gap-3 border-t border-fio py-2.5 text-size-label text-marinho';
