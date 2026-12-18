'use client';

import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type SelectValueContextValue = {
  labels: Map<string, ReactNode>;
  value?: string;
};

const SelectValueContext = createContext<SelectValueContextValue>({
  labels: new Map(),
});

function collectSelectItemLabels(children: ReactNode) {
  const labels = new Map<string, ReactNode>();

  function collect(nodes: ReactNode) {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return;

      const props = child.props as {
        children?: ReactNode;
        value?: unknown;
      };

      if (child.type === SelectItem && typeof props.value === 'string') {
        labels.set(props.value, props.children);
      } else {
        collect(props.children);
      }
    });
  }

  collect(children);
  return labels;
}

function Select({
  children,
  defaultValue,
  onValueChange,
  value,
  ...props
}: ComponentProps<typeof SelectPrimitive.Root>) {
  const [selectedValue, setSelectedValue] = useState(value ?? defaultValue);
  const labels = useMemo(() => collectSelectItemLabels(children), [children]);

  return (
    <SelectValueContext.Provider
      value={{ labels, value: value ?? selectedValue }}
    >
      <SelectPrimitive.Root
        {...props}
        defaultValue={defaultValue}
        onValueChange={(nextValue) => {
          setSelectedValue(nextValue);
          onValueChange?.(nextValue);
        }}
        value={value}
      >
        {children}
      </SelectPrimitive.Root>
    </SelectValueContext.Provider>
  );
}

function SelectGroup(props: ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group {...props} />;
}

function SelectValue(props: ComponentProps<typeof SelectPrimitive.Value>) {
  const { children, ...valueProps } = props;
  const context = useContext(SelectValueContext);
  const selectedLabel =
    context.value === undefined ? undefined : context.labels.get(context.value);

  return (
    <SelectPrimitive.Value {...valueProps}>
      {children ?? selectedLabel}
    </SelectPrimitive.Value>
  );
}

type SelectTriggerProps = Omit<
  ComponentProps<typeof SelectPrimitive.Trigger>,
  'required'
> & {
  required?: boolean;
};

function SelectTrigger({
  className,
  children,
  required,
  ...props
}: SelectTriggerProps) {
  return (
    <SelectPrimitive.Trigger
      aria-required={required || undefined}
      className={cn(
        'input-control flex h-10 w-full items-center justify-between gap-2 rounded-control border border-fio bg-branco px-3 text-left text-body text-marinho outline-none enabled:hover:border-texto2 focus:border-marinho focus:shadow-focus-input disabled:cursor-not-allowed disabled:bg-branco disabled:text-texto2 aria-invalid:border-alerta',
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown
          aria-hidden="true"
          className="text-texto2"
          size={16}
          strokeWidth={2}
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  position = 'popper',
  ...props
}: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        className={cn(
          'z-50 max-h-80 min-w-select-content overflow-hidden rounded-control border border-fio bg-branco shadow-floating',
          className,
        )}
        position={position}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex cursor-default items-center justify-center py-1">
          <ChevronUp aria-hidden="true" size={16} strokeWidth={2} />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">
          {children}
        </SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex cursor-default items-center justify-center py-1">
          <ChevronDown aria-hidden="true" size={16} strokeWidth={2} />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectLabel({
  className,
  ...props
}: ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      className={cn('px-2 py-1.5 text-meta', className)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex cursor-default select-none items-center rounded-control py-1.5 pl-8 pr-2 text-body outline-none focus:bg-faixa data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <span className="absolute left-2 flex size-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check aria-hidden="true" size={14} strokeWidth={2} />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({
  className,
  ...props
}: ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      className={cn('my-1 h-px bg-fio', className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
