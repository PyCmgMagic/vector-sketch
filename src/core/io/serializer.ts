import type { DocumentSchema } from '../model/types'
import { validateDocument, type ValidationResult } from '../model/validator'

const DRAFT_KEY = 'vectordraft:autosave:v1'

export function serializeDocument(doc: DocumentSchema): string {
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

export function saveDraftToStorage(doc: DocumentSchema): void {
  try {
    globalThis.localStorage?.setItem(DRAFT_KEY, serializeDocument(doc))
  } catch {
    // Storage access may be blocked or the quota exhausted.
  }
}

export function loadDraftFromStorage(): DocumentSchema | null {
  try {
    const text = globalThis.localStorage?.getItem(DRAFT_KEY)
    if (!text) return null
    const result = deserializeDocument(text)
    return result.ok ? result.data : null
  } catch {
    return null
  }
}

export function clearDraftFromStorage(): void {
  try {
    globalThis.localStorage?.removeItem(DRAFT_KEY)
  } catch {
    // A disabled or unavailable store has no accessible draft to clear.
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
