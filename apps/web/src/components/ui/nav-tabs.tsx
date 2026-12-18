import Link from 'next/link';

type NavTabItem = {
  active: boolean;
  href: string;
  label: string;
};

type NavTabsProps = {
  'aria-label': string;
  items: readonly NavTabItem[];
};

export function NavTabs({ 'aria-label': ariaLabel, items }: NavTabsProps) {
  return (
    <nav aria-label={ariaLabel} className="border-b border-fio">
      <div className="flex gap-6">
        {items.map(({ active, href, label }) => (
          <Link
            aria-current={active ? 'page' : undefined}
            className={`inline-flex border-b-2 px-1 py-3 text-sm text-marinho focus-visible:outline-none focus-visible:shadow-focus ${
              active
                ? 'border-marinho font-semibold'
                : 'border-transparent font-medium text-texto2 hover:text-marinho'
            }`}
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
