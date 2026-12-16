'use client';

import { toast } from 'sonner';

const notify = {
  error(title: string, description?: string) {
    return toast.error(title, { description });
  },
  success(title: string, description?: string) {
    return toast.success(title, { description });
  },
};

export { notify };
