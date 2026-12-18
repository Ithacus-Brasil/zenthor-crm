'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { notify } from '@/lib/notify';

export function FlashToast({ messages }: { messages: Record<string, string> }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const shownNotice = useRef<string | null>(null);
  const notice = searchParams.get('aviso');
  const message = notice ? messages[notice] : undefined;

  useEffect(() => {
    if (!notice || !message || shownNotice.current === notice) return;

    shownNotice.current = notice;
    notify.success(message);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('aviso');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [message, notice, pathname, router, searchParams]);

  return null;
}
