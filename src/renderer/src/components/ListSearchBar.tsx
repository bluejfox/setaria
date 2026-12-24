import { useState, type RefObject } from 'react'
import { ListFilter, Search, X } from 'lucide-react'

export interface FilterOption {
  id: string
  label: string
}

export function ListSearchBar({
  query,
  onQueryChange,
  inputRef,
  resultLabel,
  showFilters = true,
  filters,
  filterOptions,
  onToggleFilter,
  onClearFilters
}: {
  query: string
  onQueryChange: (value: string) => void
  inputRef: RefObject<HTMLInputElement | null>
  resultLabel?: string
  showFilters?: boolean
  filters: Set<string>
  filterOptions: FilterOption[]
  onToggleFilter: (id: string) => void
  onClearFilters: () => void
}) {
  const [open, setOpen] = useState(false)
  const shortcutKey = typeof navigator !== 'undefined' && navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'

  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <span className="text-[11.5px] text-faint">{resultLabel ?? ''}</span>
      <div className="flex items-center gap-2">
        {showFilters && (
          <div className="relative">
            <button
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] transition-colors ${
                filters.size > 0
                  ? 'border-line-strong bg-hover text-ink'
                  : 'border-line bg-panel text-muted hover:bg-hover hover:text-ink'
              }`}
              onClick={() => setOpen((value) => !value)}
            >
              <ListFilter size={14} strokeWidth={1.8} />
              Filters
              {filters.size > 0 && (
                <span className="ml-0.5 rounded bg-ink/15 px-1 text-[10.5px] tabular-nums text-ink">
                  {filters.size}
                </span>
              )}
            </button>
            {open && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
                <div className="absolute right-0 top-full z-20 mt-1 w-[196px] rounded-lg border border-line-strong bg-panel2 p-1 shadow-[0_16px_36px_rgba(0,0,0,0.45)]">
                  {filterOptions.map((filter) => {
                    const checked = filters.has(filter.id)
                    return (
                      <button
                        key={filter.id}
                        className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] text-muted transition-colors hover:bg-hover hover:text-ink"
                        onClick={() => onToggleFilter(filter.id)}
                      >
                        <span
                          className={`flex h-3.5 w-3.5 items-center justify-center rounded border text-[9px] ${
                            checked
                              ? 'border-ink bg-ink text-primary-fg'
                              : 'border-line bg-transparent text-transparent'
                          }`}
                        >
                          ✓
                        </span>
                        {filter.label}
                      </button>
                    )
                  })}
                  {filters.size > 0 && (
                    <button
                      className="mt-1 flex h-7 w-full items-center justify-center rounded-md border-t border-line/70 text-[11.5px] text-faint transition-colors hover:bg-hover hover:text-ink"
                      onClick={() => {
                        onClearFilters()
                        setOpen(false)
                      }}
                    >
                      清除筛选
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        <div className="flex h-8 w-[290px] items-center gap-2 rounded-lg border border-line bg-panel pl-2.5 pr-2 transition-colors focus-within:border-line-strong">
          <Search size={14} strokeWidth={1.8} className="shrink-0 text-faint" />
          <input
            ref={inputRef}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-faint"
            placeholder="Search..."
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                onQueryChange('')
                event.currentTarget.blur()
              }
            }}
          />
          {query ? (
            <button
              className="rounded p-0.5 text-faint transition-colors hover:bg-hover hover:text-ink"
              title="清除搜索"
              onClick={() => {
                onQueryChange('')
                inputRef.current?.focus()
              }}
            >
              <X size={12} />
            </button>
          ) : (
            <span className="flex shrink-0 items-center gap-1">
              <kbd className="rounded border border-line bg-frame px-1.5 py-0.5 font-mono text-[10px] leading-none text-faint">
                {shortcutKey}
              </kbd>
              <kbd className="rounded border border-line bg-frame px-1.5 py-0.5 font-mono text-[10px] leading-none text-faint">
                F
              </kbd>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
