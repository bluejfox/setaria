import { useEffect, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import Link from '@tiptap/extension-link'
import Image from '@tiptap/extension-image'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Redo2,
  Strikethrough,
  Undo2
} from 'lucide-react'

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:opacity-35 ${
        active ? 'bg-hover text-ink' : 'text-muted hover:bg-hover hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

function ToolbarSeparator() {
  return <span className="mx-1 h-4 w-px bg-line" />
}

function MarkdownToolbar({ editor }: { editor: Editor | null }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!editor) return
    const refresh = () => setTick((value) => value + 1)
    editor.on('selectionUpdate', refresh)
    editor.on('transaction', refresh)
    return () => {
      editor.off('selectionUpdate', refresh)
      editor.off('transaction', refresh)
    }
  }, [editor])

  if (!editor) return null
  const chain = () => editor.chain().focus()
  const setLink = () => {
    const previous = editor.getAttributes('link').href as string | undefined
    const url = window.prompt('链接地址（留空移除链接）', previous ?? 'https://')
    if (url === null) return
    const value = url.trim()
    if (!value) {
      chain().extendMarkRange('link').unsetLink().run()
      return
    }
    chain().extendMarkRange('link').setLink({ href: value }).run()
  }
  const addImage = () => {
    const url = window.prompt('图片地址')
    if (!url?.trim()) return
    chain().setImage({ src: url.trim() }).run()
  }

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-line bg-frame/50 px-2 py-1">
      <ToolbarButton label="正文" active={editor.isActive('paragraph')} onClick={() => chain().setParagraph().run()}>
        <span className="text-[11px] font-medium">T</span>
      </ToolbarButton>
      <ToolbarButton
        label="一级标题"
        active={editor.isActive('heading', { level: 1 })}
        onClick={() => chain().toggleHeading({ level: 1 }).run()}
      >
        <Heading1 size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="二级标题"
        active={editor.isActive('heading', { level: 2 })}
        onClick={() => chain().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="三级标题"
        active={editor.isActive('heading', { level: 3 })}
        onClick={() => chain().toggleHeading({ level: 3 }).run()}
      >
        <Heading3 size={14} />
      </ToolbarButton>
      <ToolbarSeparator />
      <ToolbarButton label="加粗" active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()}>
        <Bold size={14} />
      </ToolbarButton>
      <ToolbarButton label="斜体" active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()}>
        <Italic size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="删除线"
        active={editor.isActive('strike')}
        onClick={() => chain().toggleStrike().run()}
      >
        <Strikethrough size={14} />
      </ToolbarButton>
      <ToolbarSeparator />
      <ToolbarButton
        label="无序列表"
        active={editor.isActive('bulletList')}
        onClick={() => chain().toggleBulletList().run()}
      >
        <List size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="有序列表"
        active={editor.isActive('orderedList')}
        onClick={() => chain().toggleOrderedList().run()}
      >
        <ListOrdered size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="任务列表"
        active={editor.isActive('taskList')}
        onClick={() => chain().toggleTaskList().run()}
      >
        <ListTodo size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="引用"
        active={editor.isActive('blockquote')}
        onClick={() => chain().toggleBlockquote().run()}
      >
        <Quote size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="代码块"
        active={editor.isActive('codeBlock')}
        onClick={() => chain().toggleCodeBlock().run()}
      >
        <Code2 size={14} />
      </ToolbarButton>
      <ToolbarSeparator />
      <ToolbarButton label="链接" active={editor.isActive('link')} onClick={setLink}>
        <Link2 size={14} />
      </ToolbarButton>
      <ToolbarButton label="图片" onClick={addImage}>
        <ImageIcon size={14} />
      </ToolbarButton>
      <ToolbarSeparator />
      <ToolbarButton label="撤销" disabled={!editor.can().undo()} onClick={() => chain().undo().run()}>
        <Undo2 size={14} />
      </ToolbarButton>
      <ToolbarButton label="重做" disabled={!editor.can().redo()} onClick={() => chain().redo().run()}>
        <Redo2 size={14} />
      </ToolbarButton>
    </div>
  )
}

export function MarkdownEditor({
  content,
  onChange
}: {
  content: string
  onChange: (value: string) => void
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' }
      }),
      Image.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: '开始编写 Markdown…' }),
      Markdown.configure({ indentation: { style: 'space', size: 2 } })
    ],
    content,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        class: 'markdown-prosemirror outline-none'
      }
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getMarkdown())
    }
  })

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0d0d0f]">
      <MarkdownToolbar editor={editor} />
      <div className="min-h-0 flex-1 overflow-auto">
        <EditorContent editor={editor} className="h-full" />
      </div>
    </div>
  )
}
