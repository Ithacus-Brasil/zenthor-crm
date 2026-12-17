'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';

type ExportCsvButtonProps = {
  disabledDescription: string;
  href: string;
  label: string;
  rowCount: number;
};

function ExportCsvButton({
  disabledDescription,
  href,
  label,
  rowCount,
}: ExportCsvButtonProps) {
  if (rowCount === 0) {
    return (
      <Tooltip content={disabledDescription}>
        <span aria-disabled="true" className="inline-flex" tabIndex={0}>
          <Button disabled variant="secondary">
            {label}
          </Button>
        </span>
      </Tooltip>
    );
  }

  return (
    <Button asChild variant="secondary">
      <Link href={href}>{label}</Link>
    </Button>
  );
}

export { ExportCsvButton };
