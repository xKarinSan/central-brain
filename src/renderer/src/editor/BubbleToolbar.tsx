import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useState } from 'react'
import { addPreviewCard, normalizeHref } from './linkCard'

function Btn({
  active,
  title,
  onClick,
  children
}: {
  active?: boolean
  title: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      title={title}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded-md text-sm ${active ? 'bg-blue-50 text-blue-600' : 'text-neutral-700 hover:bg-neutral-100'}`}
    >
      {children}
    </button>
  )
}

/** Floating format bar on text selection (design 02): B I U S highlight code link. */
export function BubbleToolbar({ editor }: { editor: Editor }): React.JSX.Element {
  const [linkOpen, setLinkOpen] = useState(false)
  const [url, setUrl] = useState('')
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      highlight: e.isActive('highlight'),
      code: e.isActive('code'),
      link: e.isActive('link')
    })
  })

  const openLink = (): void => {
    setUrl((editor.getAttributes('link').href as string | undefined) ?? '')
    setLinkOpen(true)
  }
  const apply = (): void => {
    const href = normalizeHref(url)
    const wasLink = editor.isActive('link')
    const chain = editor.chain().focus().extendMarkRange('link')
    if (href) chain.setLink({ href }).run()
    else chain.unsetLink().run()
    setLinkOpen(false)
    // A new web link also gets a preview card below its paragraph, when the page has one.
    if (href && !wasLink) void addPreviewCard(editor, href)
  }
  const run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => () =>
    fn(editor.chain().focus()).run()

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: 'top' }}
      shouldShow={({ editor: e, state }) =>
        e.isEditable &&
        !(state.selection instanceof NodeSelection) &&
        (!state.selection.empty || linkOpen) &&
        !e.isActive('codeBlock')
      }
    >
      <div className="rounded-lg border border-neutral-200 bg-white p-1 shadow-lg">
        {linkOpen ? (
          <form
            className="w-[312px] p-2"
            onSubmit={(e) => {
              e.preventDefault()
              apply()
            }}
          >
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-neutral-800">Link URL</span>
              <input
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setLinkOpen(false)}
                placeholder="https://"
                className="w-full rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
              />
            </label>
            <div className="mt-2.5 flex items-center justify-between gap-3">
              <span className="text-xs text-neutral-500">A preview card appears if available</span>
              <button
                type="submit"
                className="rounded-md bg-neutral-900 px-3.5 py-1.5 text-sm font-medium text-white"
              >
                Apply
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-0.5">
            <Btn title="Bold" active={s.bold} onClick={run((c) => c.toggleBold())}>
              <b>B</b>
            </Btn>
            <Btn title="Italic" active={s.italic} onClick={run((c) => c.toggleItalic())}>
              <i>i</i>
            </Btn>
            <Btn title="Underline" active={s.underline} onClick={run((c) => c.toggleUnderline())}>
              <u>U</u>
            </Btn>
            <Btn title="Strikethrough" active={s.strike} onClick={run((c) => c.toggleStrike())}>
              <s>S</s>
            </Btn>
            <span className="mx-1 h-4 w-px bg-neutral-200" />
            <Btn title="Highlight" active={s.highlight} onClick={run((c) => c.toggleHighlight())}>
              <span className="rounded bg-yellow-200 px-1 text-xs font-semibold">A</span>
            </Btn>
            <Btn title="Inline code" active={s.code} onClick={run((c) => c.toggleCode())}>
              {'</>'}
            </Btn>
            <Btn title="Link" active={s.link} onClick={openLink}>
              ↗
            </Btn>
          </div>
        )}
      </div>
    </BubbleMenu>
  )
}
