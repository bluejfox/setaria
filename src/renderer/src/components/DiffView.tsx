export interface DiffLine {
  oldNo?: number
  newNo?: number
  kind: 'add' | 'del' | 'ctx' | 'hunk' | 'meta'
  text: string
}

export function parseDiff(diff: string): DiffLine[] {
  const result: DiffLine[] = []
  let oldNo = 0
  let newNo = 0
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
      if (match) {
        oldNo = Number(match[1])
        newNo = Number(match[2])
      }
      result.push({ kind: 'hunk', text: raw })
      continue
    }
    if (
      raw.startsWith('diff --git ') ||
      raw.startsWith('index ') ||
      raw.startsWith('--- ') ||
      raw.startsWith('+++ ') ||
      raw.startsWith('new file') ||
      raw.startsWith('deleted file') ||
      raw.startsWith('old mode') ||
      raw.startsWith('new mode') ||
      raw.startsWith('rename ') ||
      raw.startsWith('similarity ')
    ) {
      result.push({ kind: 'meta', text: raw })
      continue
    }
    if (raw.startsWith('+')) {
      result.push({ oldNo: undefined, newNo: newNo++, kind: 'add', text: raw.slice(1) })
    } else if (raw.startsWith('-')) {
      result.push({ oldNo: oldNo++, newNo: undefined, kind: 'del', text: raw.slice(1) })
    } else if (raw.startsWith('\\')) {
      result.push({ kind: 'meta', text: raw })
    } else {
      result.push({ oldNo: oldNo++, newNo: newNo++, kind: 'ctx', text: raw.startsWith(' ') ? raw.slice(1) : raw })
    }
  }
  return result
}

export function DiffLines({ diff, maxLines = 5000 }: { diff: string; maxLines?: number }) {
  const lines = parseDiff(diff)
  return (
    <div className="min-w-max py-1 font-mono text-[12px] leading-[18px]">
      {lines.slice(0, maxLines).map((line, index) => {
        if (line.kind === 'meta') {
          return (
            <div key={index} className="px-3 text-[11px] text-faint">
              {line.text}
            </div>
          )
        }
        if (line.kind === 'hunk') {
          return (
            <div key={index} className="bg-info/10 px-3 text-[11px] text-info">
              {line.text}
            </div>
          )
        }
        const bg = line.kind === 'add' ? 'bg-ok/10' : line.kind === 'del' ? 'bg-bad/10' : ''
        const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '
        return (
          <div key={index} className={`flex ${bg}`}>
            <span className="w-11 shrink-0 select-none pr-2 text-right text-[11px] text-faint">
              {line.oldNo ?? ''}
            </span>
            <span className="w-11 shrink-0 select-none pr-2 text-right text-[11px] text-faint">
              {line.newNo ?? ''}
            </span>
            <span
              className={`w-4 shrink-0 select-none text-center ${
                line.kind === 'add' ? 'text-ok' : line.kind === 'del' ? 'text-bad' : 'text-faint'
              }`}
            >
              {sign}
            </span>
            <span className="selectable whitespace-pre pr-4 text-ink">{line.text}</span>
          </div>
        )
      })}
    </div>
  )
}
