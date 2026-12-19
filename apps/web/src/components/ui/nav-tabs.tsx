import Link from 'next/link';
import { cn } from '@/lib/utils';

type NavTabItem = {
  active: boolean;
  href: string;
  label: string;
};

type NavTabsProps = {
  'aria-label': string;
  className?: string;
  items: readonly NavTabItem[];
};

export function NavTabs({
  'aria-label': ariaLabel,
  className,
  items,
}: NavTabsProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className={cn('border-b border-fio', className)}
    >
      <div className="flex gap-5">
        {items.map(({ active, href, label }) => (
          <Link
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex border-b-2 py-2 text-size-body focus-visible:outline-none focus-visible:shadow-focus',
              active
                ? 'border-marinho font-semibold text-marinho'
                : 'border-transparent text-texto2 hover:text-marinho',
            )}
            href={href}
            key={href}
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
