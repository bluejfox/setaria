import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { TaskColumn, TaskItem } from '@shared/types'
import { TaskRow } from './TaskRow'

export function VirtualTaskList({ tasks, columns }: { tasks: TaskItem[]; columns: TaskColumn[] }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: tasks.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 78,
    overscan: 8
  })

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-line bg-panel">
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map((virtualItem) => {
          const task = tasks[virtualItem.index]
          return (
            <div
              key={task.id}
              data-index={virtualItem.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualItem.start}px)`
              }}
              className="border-b border-line/70 last:border-b-0"
            >
              <TaskRow task={task} columns={columns} showProject={false} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
