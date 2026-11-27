import { readFile } from 'fs/promises'
import { atomicWrite } from './atomicWrite'

export interface Settings {
  vaultPath?: string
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
