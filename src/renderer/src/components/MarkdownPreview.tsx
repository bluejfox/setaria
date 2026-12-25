import { useEffect, useMemo, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeRaw from 'rehype-raw'
import rehypeKatex from 'rehype-katex'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import 'katex/dist/katex.min.css'

const SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'details', 'summary', 'kbd', 'sub', 'sup', 'ins', 'mark'],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] ?? []), 'id'],
    a: [...(defaultSchema.attributes?.a ?? []), 'href', 'title'],
    code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-[\w-]+$/]],
    pre: [...(defaultSchema.attributes?.pre ?? []), ['className', /^language-[\w-]+$/]],
    span: [...(defaultSchema.attributes?.span ?? []), ['className', /^(?:katex|math-)[\w-]*$/]],
    div: [...(defaultSchema.attributes?.div ?? []), ['className', /^(?:katex|language-)[\w-]*$/]],
    details: [...(defaultSchema.attributes?.details ?? []), 'open'],
    img: [...(defaultSchema.attributes?.img ?? []), 'src', 'alt', 'title'],
    input: [...(defaultSchema.attributes?.input ?? []), 'type', 'checked', 'disabled'],
    td: [...(defaultSchema.attributes?.td ?? []), 'align'],
    th: [...(defaultSchema.attributes?.th ?? []), 'align']
  }
}

function resolveRelative(baseFile: string, src: string): string {
  if (/^(?:https?:|data:|file:)/i.test(src)) return src
  const index = baseFile.lastIndexOf('/')
  const baseDir = index >= 0 ? baseFile.slice(0, index) : ''
  const raw = src.startsWith('/') ? src : `${baseDir}/${src}`
  const stack: string[] = []
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return `/${stack.join('/')}`
}

function MarkdownImage({
  src,
  alt,
  title,
  filePath
}: {
  src?: string
  alt?: string
  title?: string
  filePath: string
}) {
  const [resolved, setResolved] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setResolved(null)
    setFailed(false)
    if (!src) return
    if (/^(?:https?:|data:)/i.test(src)) {
      setResolved(src)
      return
    }
    const target = resolveRelative(filePath, src)
    void window.api
      .readFilePreview(target)
      .then((res) => {
        if (cancelled) return
        if (res.ok && res.dataUrl) setResolved(res.dataUrl)
        else setFailed(true)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [src, filePath])

  if (failed) {
    return <span className="text-[12px] text-faint">[图片无法加载：{src}]</span>
  }
  if (!resolved) {
    return <span className="text-[12px] text-faint">正在加载图片…</span>
  }
  return <img src={resolved} alt={alt ?? ''} title={title} className="my-3 max-w-full rounded border border-line" />
}

export function MarkdownPreview({ content, filePath }: { content: string; filePath: string }) {
  const components = useMemo<Components>(
    () => ({
      a: ({ href, children, ...props }) => (
        <a
          {...props}
          href={href}
          onClick={(event) => {
            if (href && /^https?:\/\//i.test(href)) {
              event.preventDefault()
              void window.api.openExternal(href)
            }
          }}
        >
          {children}
        </a>
      ),
      img: ({ src, alt, title }) => (
        <MarkdownImage
          src={typeof src === 'string' ? src : undefined}
          alt={alt}
          title={title}
          filePath={filePath}
        />
      )
    }),
    [filePath]
  )

  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, SANITIZE_SCHEMA], rehypeKatex]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
