import { imageSourceError } from '../model/imageSource'
import type { DocumentSchema } from '../model/types'
import { validateDocument, type ValidationResult } from '../model/validator'

const DRAFT_KEY = 'vectordraft:autosave:v1'
const TAB_DRAFT_KEY = 'vectordraft:tab-draft:v1'

function readDraft(getText: () => string | null | undefined): DocumentSchema | null {
  try {
    const text = getText()
    if (!text) return null
    const result = deserializeDocument(text)
    return result.ok ? result.data : null
  } catch {
    return null
  }
}

export type DraftSaveStatus = 'saved' | 'tab-only' | 'shared-only' | 'failed'

function writeDraft(getStorage: () => Storage | undefined, key: string, text: string): boolean {
  try {
    const storage = getStorage()
    if (!storage) return false
    storage.setItem(key, text)
    return true
  } catch {
    return false
  }
}

function saveTabDraft(text: string): boolean {
  return writeDraft(() => globalThis.window?.sessionStorage, TAB_DRAFT_KEY, text)
}

export function serializeDocument(doc: DocumentSchema): string {
  for (const element of doc.elements) {
    if (element.type !== 'image') continue
    const error = imageSourceError(element.src)
    if (error) throw new Error(error)
  }
  return JSON.stringify(doc, null, 2)
}

export function deserializeDocument(jsonText: string): ValidationResult<DocumentSchema> {
  let data: unknown
  try {
    data = JSON.parse(jsonText)
  } catch {
    return { ok: false, error: 'JSON 格式错误，请检查文件是否完整。' }
  }
  const result = validateDocument(data)
  // Keep extension fields from imported V1 files when they are saved again.
  return result.ok ? { ok: true, data: data as DocumentSchema } : result
}

export function saveDraftToStorage(doc: DocumentSchema): DraftSaveStatus {
  let text: string
  try {
    text = serializeDocument(doc)
  } catch {
    return 'failed'
  }
  const tabSaved = saveTabDraft(text)
  // Keep the last saved drawing for new tabs and reopening the app.
  const sharedSaved = writeDraft(() => globalThis.localStorage, DRAFT_KEY, text)
  if (tabSaved) return sharedSaved ? 'saved' : 'tab-only'
  return sharedSaved ? 'shared-only' : 'failed'
}

export function loadDraftFromStorage(): DocumentSchema | null {
  return readDraft(() => globalThis.window?.sessionStorage.getItem(TAB_DRAFT_KEY))
    ?? readDraft(() => globalThis.localStorage?.getItem(DRAFT_KEY))
}

export function restoreDraftForTab(createBlank: () => DocumentSchema): DocumentSchema {
  const doc = loadDraftFromStorage() ?? createBlank()
  // Pin the initial drawing, including a blank canvas, before another tab can update the shared copy.
  saveTabDraft(serializeDocument(doc))
  return doc
}

export function clearDraftFromStorage(): void {
  try {
    globalThis.window?.sessionStorage.removeItem(TAB_DRAFT_KEY)
  } catch {
    // Session storage may be unavailable.
  }
  try {
    globalThis.localStorage?.removeItem(DRAFT_KEY)
  } catch {
    // Local storage may be unavailable.
  }
}

export function triggerFileDownload(blobOrText: Blob | string, filename: string, mimeType = 'text/plain;charset=utf-8'): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('当前环境不支持文件下载。')
  }
  const link = document.createElement('a')
  const blob = typeof blobOrText === 'string' ? new Blob([blobOrText], { type: mimeType }) : blobOrText
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    // Let the browser start reading the URL before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
