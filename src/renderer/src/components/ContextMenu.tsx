import * as ContextMenuPrimitive from 'radix-ui/context-menu'
import { Check, ChevronRight } from 'lucide-react'
import type { ComponentProps } from 'react'

export function ContextMenu(props: ComponentProps<typeof ContextMenuPrimitive.Root>) {
  return <ContextMenuPrimitive.Root modal={false} {...props} />
}

export function ContextMenuTrigger(props: ComponentProps<typeof ContextMenuPrimitive.Trigger>) {
  return <ContextMenuPrimitive.Trigger {...props} />
}

export function ContextMenuContent({
  className,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Content>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        className={`z-[100] min-w-[176px] overflow-hidden rounded-lg border border-line-strong bg-panel2 p-1 text-ink shadow-[0_16px_36px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] ${className ?? ''}`}
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        {...props}
      />
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuItem({
  className,
  destructive,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Item> & { destructive?: boolean }) {
  return (
    <ContextMenuPrimitive.Item
      className={`flex h-8 w-full cursor-default select-none items-center gap-2 rounded-md px-2 text-[12px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 ${
        destructive
          ? 'text-muted data-[highlighted]:bg-bad/15 data-[highlighted]:text-bad'
          : 'text-muted data-[highlighted]:bg-hover data-[highlighted]:text-ink'
      } ${className ?? ''}`}
      {...props}
    />
  )
}

export function ContextMenuSeparator(props: ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className="my-1 h-px bg-line" {...props} />
}

export function ContextMenuSub(props: ComponentProps<typeof ContextMenuPrimitive.Sub>) {
  return <ContextMenuPrimitive.Sub {...props} />
}

export function ContextMenuSubTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.SubTrigger>) {
  return (
    <ContextMenuPrimitive.SubTrigger
      className={`flex h-8 w-full cursor-default select-none items-center gap-2 rounded-md px-2 text-[12px] text-muted outline-none data-[highlighted]:bg-hover data-[highlighted]:text-ink data-[state=open]:bg-hover data-[state=open]:text-ink ${className ?? ''}`}
      {...props}
    >
      {children}
      <ChevronRight size={12} className="ml-auto shrink-0 text-faint" />
    </ContextMenuPrimitive.SubTrigger>
  )
}

export function ContextMenuSubContent({
  className,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.SubContent>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.SubContent
        className={`z-[110] min-w-[140px] overflow-hidden rounded-lg border border-line-strong bg-panel2 p-1 text-ink shadow-[0_16px_36px_rgba(0,0,0,0.45)] ${className ?? ''}`}
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        {...props}
      />
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuRadioGroup(props: ComponentProps<typeof ContextMenuPrimitive.RadioGroup>) {
  return <ContextMenuPrimitive.RadioGroup {...props} />
}

export function ContextMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.RadioItem>) {
  return (
    <ContextMenuPrimitive.RadioItem
      className={`relative flex h-8 w-full cursor-default select-none items-center gap-2 rounded-md py-1.5 pl-2 pr-7 text-[12px] text-muted outline-none data-[highlighted]:bg-hover data-[highlighted]:text-ink data-[disabled]:pointer-events-none data-[disabled]:opacity-40 ${className ?? ''}`}
      {...props}
    >
      {children}
      <span className="absolute right-2 flex size-3.5 items-center justify-center">
        <ContextMenuPrimitive.ItemIndicator>
          <Check size={12} strokeWidth={2} />
        </ContextMenuPrimitive.ItemIndicator>
      </span>
    </ContextMenuPrimitive.RadioItem>
  )
}
