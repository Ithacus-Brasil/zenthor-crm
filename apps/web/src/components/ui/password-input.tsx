'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { InputProps } from '@/components/ui/input';

type PasswordInputProps = Omit<InputProps, 'suffixAction' | 'type'> & {
  initiallyVisible?: boolean;
};

function PasswordInput({
  initiallyVisible = false,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(initiallyVisible);
  const inputId = props.id ?? 'password';

  return (
    <Input
      {...props}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      suffixAction={
        <Button
          aria-controls={inputId}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={visible}
          disabled={props.disabled}
          iconOnly={visible ? EyeOff : Eye}
          onClick={() => setVisible((current) => !current)}
          size="sm"
          type="button"
          variant="ghost"
        />
      }
      type={visible ? 'text' : 'password'}
    />
  );
}

export { PasswordInput };
export type { PasswordInputProps };
