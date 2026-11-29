import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useCallback, useEffect, useState } from 'react'
import { BLOCK_KINDS, currentKind, turnInto } from './blockTypes'
import { normalizeHref } from './linkCard'
import { COMMENT_START_EVENT } from './useComments'

/** Sent by the link hover popover to open the link form for the link it selected. */
export const EDIT_LINK_EVENT = 'cb-edit-link'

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
  const [typeOpen, setTypeOpen] = useState(false)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      highlight: e.isActive('highlight'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      kind: currentKind(e)
    })
  })

  // A link on selected text is only a link: it never becomes a preview card.
  const openLink = useCallback((): void => {
    // With the cursor inside a link, edit the whole link rather than nothing.
    if (editor.isActive('link')) editor.chain().focus().extendMarkRange('link').run()
    setUrl((editor.getAttributes('link').href as string | undefined) ?? '')
    setLinkOpen(true)
  }, [editor])
  const apply = (): void => {
    const href = normalizeHref(url)
    const chain = editor.chain().focus().extendMarkRange('link')
    if (href) chain.setLink({ href }).run()
    else chain.unsetLink().run()
    setLinkOpen(false)
  }
  const removeLink = (): void => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run()
    setLinkOpen(false)
  }

  useEffect(() => {
    const dom = editor.view.dom
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return
      if (editor.state.selection.empty && !editor.isActive('link')) return
      e.preventDefault()
      openLink()
    }
    dom.addEventListener('keydown', onKey)
    window.addEventListener(EDIT_LINK_EVENT, openLink)
    return () => {
      dom.removeEventListener('keydown', onKey)
      window.removeEventListener(EDIT_LINK_EVENT, openLink)
    }
  }, [editor, openLink])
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
              {s.link ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={removeLink}
                  className="rounded-md px-2 py-1.5 text-sm text-red-600 hover:bg-red-50"
                >
                  Remove link
                </button>
              ) : (
                <span className="text-xs text-neutral-500">Ctrl K</span>
              )}
              <button
                type="submit"
                className="rounded-md bg-neutral-900 px-3.5 py-1.5 text-sm font-medium text-white"
              >
                Apply
              </button>
            </div>
          </form>
        ) : (
          <div className="relative flex items-center gap-0.5">
            <button
              title="Turn into"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTypeOpen((o) => !o)}
              className="flex h-7 items-center gap-1 rounded-md px-2 text-sm text-neutral-700 hover:bg-neutral-100"
            >
              {BLOCK_KINDS.find((k) => k.kind === s.kind)?.label ?? 'Text'}
              <span className="text-[10px] text-neutral-500">▾</span>
            </button>
            {typeOpen && (
              <div className="absolute top-full left-0 z-10 mt-1 w-[180px] rounded-lg border border-neutral-200 bg-white p-1 shadow-lg">
                {BLOCK_KINDS.map(({ kind, label, icon }) => (
                  <button
                    key={kind}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      turnInto(editor, kind)
                      setTypeOpen(false)
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-neutral-100 ${kind === s.kind ? 'text-blue-600' : 'text-neutral-800'}`}
                  >
                    <span className="w-6 text-center text-xs font-semibold text-neutral-500">
                      {icon}
                    </span>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <span className="mx-1 h-4 w-px bg-neutral-200" />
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
            <span className="mx-1 h-4 w-px bg-neutral-200" />
            <Btn
              title="Comment"
              onClick={() => window.dispatchEvent(new Event(COMMENT_START_EVENT))}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2.5 3.5h11v7h-6l-3 2.500v-2.500h-2z" />
              </svg>
            </Btn>
          </div>
        )}
      </div>
    </BubbleMenu>
  )
}
