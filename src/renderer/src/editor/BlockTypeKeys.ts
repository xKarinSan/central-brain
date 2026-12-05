import { Extension } from '@tiptap/core'
import { turnInto, type BlockKind } from './blockTypes'

/** Notion's shortcuts for changing the type of the block the cursor is in (Ctrl on Windows and Linux, Cmd on a Mac). */
export const BLOCK_TYPE_KEYS: Record<string, BlockKind> = {
  'Mod-Shift-0': 'text',
  'Mod-Shift-1': 'h1',
  'Mod-Shift-2': 'h2',
  'Mod-Shift-3': 'h3',
  'Mod-Shift-5': 'bullet',
  'Mod-Shift-6': 'ordered',
  'Mod-Shift-7': 'toggle',
  'Mod-Shift-8': 'code',
  'Mod-Shift-9': 'quote'
}

/**
 * Turn into: the same change as the block menu's "Turn into", from the keyboard. Runs before the
 * editor's own shortcuts, which use some of the same keys for other things (Ctrl+Shift+7 and 8
 * are the numbered and bulleted list there, and Notion has them on 6 and 5).
 */
export const BlockTypeKeys = Extension.create({
  name: 'blockTypeKeys',
  priority: 200,
  addKeyboardShortcuts() {
    return Object.fromEntries(
      Object.entries(BLOCK_TYPE_KEYS).map(([key, kind]) => [
        key,
        ({ editor }) => {
          turnInto(editor, kind)
          return true
        }
      ])
    )
  }
})
