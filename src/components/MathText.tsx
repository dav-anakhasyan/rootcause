import katex from 'katex'
import { memo, useMemo } from 'react'

/** Renders plain text with $inline math$ segments via KaTeX. */
export const MathText = memo(function MathText({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => {
    return text
      .split(/(\$[^$]+\$)/g)
      .map((part) => {
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          return katex.renderToString(part.slice(1, -1), { throwOnError: false })
        }
        return part.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
      })
      .join('')
  }, [text])
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
})
