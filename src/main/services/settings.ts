import { readFile } from 'fs/promises'
import { atomicWrite } from './atomicWrite'

export interface McpSettings {
  enabled: boolean
  port: number
  token: string
}

export interface Settings {
  vaultPath?: string
  mcp?: McpSettings
}

export async function loadSettings(file: string): Promise<Settings> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Settings
  } catch {
    return {}
  }
}

export async function saveSettings(file: string, settings: Settings): Promise<void> {
  await atomicWrite(file, JSON.stringify(settings, null, 2))
}

let writes: Promise<unknown> = Promise.resolve()

/** Changes some settings and keeps the rest. Updates run one after the other. */
export function updateSettings(file: string, patch: Partial<Settings>): Promise<void> {
  const run = writes.then(async () =>
    saveSettings(file, { ...(await loadSettings(file)), ...patch })
  )
  writes = run.catch(() => undefined)
  return run
}
