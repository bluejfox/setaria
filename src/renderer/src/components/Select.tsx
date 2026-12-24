import * as SelectPrimitive from 'radix-ui/select'
import { Check, ChevronDown } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

const EMPTY_VALUE = '__empty__'

export function Select({
  value,
  onChange,
  options,
  className,
  placeholder,
  title,
  disabled,
  ariaLabel
}: {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  className?: string
  placeholder?: string
  title?: string
  disabled?: boolean
  ariaLabel?: string
}) {
  const radixValue = value === '' ? EMPTY_VALUE : value
  return (
    <SelectPrimitive.Root
      value={radixValue}
      onValueChange={(next) => onChange(next === EMPTY_VALUE ? '' : next)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        title={title}
        aria-label={ariaLabel}
        className={`flex cursor-pointer select-none items-center justify-between gap-1.5 outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
          className ?? ''
        }`}
      >
        <SelectPrimitive.Value placeholder={placeholder ?? ''} />
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={12} strokeWidth={1.8} className="shrink-0 text-faint" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-[100] max-h-[260px] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line-strong bg-panel2 text-ink shadow-[0_16px_36px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => {
              const itemValue = option.value === '' ? EMPTY_VALUE : option.value
              return (
                <SelectPrimitive.Item
                  key={itemValue}
                  value={itemValue}
                  disabled={option.disabled}
                  className="relative flex w-full cursor-default select-none items-center rounded-md py-1.5 pl-2 pr-7 text-[12px] text-muted outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-hover data-[highlighted]:text-ink"
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <span className="absolute right-2 flex size-3.5 items-center justify-center">
                    <SelectPrimitive.ItemIndicator>
                      <Check size={12} strokeWidth={2} />
                    </SelectPrimitive.ItemIndicator>
                  </span>
                </SelectPrimitive.Item>
              )
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}
