import { Extension } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion from '@tiptap/suggestion'
import { SlashMenu, type SlashMenuHandle } from './SlashMenu'
import { filterSlashItems, slashItems, type SlashItem } from './slashItems'

interface MenuProps {
  items: SlashItem[]
  command: (item: SlashItem) => void
  clientRect?: (() => DOMRect | null) | null
}

const toProps = (
  p: MenuProps
): { items: SlashItem[]; command: MenuProps['command']; rect: DOMRect | null } => ({
  items: p.items,
  command: p.command,
  rect: p.clientRect?.() ?? null
})

/** `/` opens the block menu; typing filters it. */
export const SlashCommand = Extension.create({
  name: 'slashCommand',
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        items: ({ query }) => filterSlashItems(slashItems, query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let component: ReactRenderer<SlashMenuHandle> | null = null
          return {
            onStart: (p) => {
              component = new ReactRenderer(SlashMenu, { props: toProps(p), editor: p.editor })
              document.body.appendChild(component.element)
            },
            onUpdate: (p) => component?.updateProps(toProps(p)),
            onKeyDown: (p) => {
              if (p.event.key === 'Escape') return false
              return component?.ref?.onKeyDown(p.event) ?? false
            },
            onExit: () => {
              component?.element.remove()
              component?.destroy()
              component = null
            }
          }
        }
      })
    ]
  }
})
