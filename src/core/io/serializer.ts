import type { CanvasElement, DocumentSchema, ElementGroup } from '../model/types'

const DRAFT_KEY = 'vectordraft:autosave:v1'

type ReadResult = { ok: true; data: DocumentSchema } | { ok: false; error: string }

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isOneOf(value: unknown, choices: readonly string[]): boolean {
  return typeof value === 'string' && choices.includes(value)
}

function isPoint(value: unknown): boolean {
  return isObject(value) && isNumber(value.x) && isNumber(value.y)
}

function isBinding(value: unknown): boolean {
  return value === null || (isObject(value) && isNonBlank(value.elementId)
    && isOneOf(value.side, ['top', 'right', 'bottom', 'left']))
}

function hasTextStyle(value: Record<string, unknown>): boolean {
  return typeof value.text === 'string' && isNonBlank(value.color)
    && isOneOf(value.fontFamily, ['sans', 'serif', 'mono'])
    && isNumber(value.fontSize) && value.fontSize > 0
}

function invalid(path: string, message: string): never {
  throw new Error(`${path}：${message}`)
}

function checkElement(value: unknown, path: string): asserts value is CanvasElement {
  if (!isObject(value)) invalid(path, '元素必须是对象')
  if (!isNonBlank(value.id) || !isNonBlank(value.name)) invalid(path, '元素 ID 或名称无效')
  if (value.groupId !== null && !isNonBlank(value.groupId)) invalid(path, 'groupId 必须是组 ID 或 null')
  if (!isNumber(value.x) || !isNumber(value.y) || !isNumber(value.rotation)) {
    invalid(path, '坐标与旋转角度必须是有限数值')
  }
  if (!isNumber(value.width) || value.width < 0 || !isNumber(value.height) || value.height < 0) {
    invalid(path, '宽高必须是非负有限数值')
  }
  if (typeof value.visible !== 'boolean' || typeof value.locked !== 'boolean') {
    invalid(path, 'visible 和 locked 必须是布尔值')
  }
  const style = value.style
  if (!isObject(style) || !isNonBlank(style.stroke) || !isNonBlank(style.fill)
    || !isOneOf(style.strokeDash, ['solid', 'dashed', 'dotted'])
    || !isNumber(style.strokeWidth) || style.strokeWidth < 1 || style.strokeWidth > 16
    || !isNumber(style.opacity) || style.opacity < 0 || style.opacity > 1) {
    invalid(`${path}.style`, '样式无效，请检查颜色、线型、线宽（1–16）和不透明度（0–1）')
  }

  switch (value.type) {
    case 'rect':
    case 'ellipse':
    case 'diamond':
      if (value.type === 'rect' && (!isNumber(value.cornerRadius) || value.cornerRadius < 0)) {
        invalid(`${path}.cornerRadius`, '圆角半径必须是非负有限数值')
      }
      if (value.label !== undefined && (!isObject(value.label) || !hasTextStyle(value.label))) {
        invalid(`${path}.label`, '内置标签的文字、字体、字号或颜色无效')
      }
      return
    case 'line':
    case 'arrow':
      if (!isPoint(value.startPoint) || !isPoint(value.endPoint)) invalid(path, '连线端点坐标无效')
      if (!isBinding(value.startBinding) || !isBinding(value.endBinding)) invalid(path, '连线锚点绑定无效')
      if (!isOneOf(value.startHead, ['none', 'arrow', 'dot']) || !isOneOf(value.endHead, ['none', 'arrow', 'dot'])
        || !isOneOf(value.routeMode, ['straight', 'orthogonal'])) invalid(path, '端点样式或路由模式无效')
      return
    case 'freehand':
      if (!Array.isArray(value.points) || !value.points.length || !value.points.every(isPoint)) {
        invalid(`${path}.points`, '画笔点列至少需要一个有效坐标')
      }
      return
    case 'text':
      if (!hasTextStyle(value) || !isOneOf(value.fontWeight, ['normal', 'bold'])
        || !isOneOf(value.textAlign, ['left', 'center', 'right'])) invalid(path, '文字内容或排版属性无效')
      return
    default:
      invalid(`${path}.type`, '未知元素类型')
  }
}

function checkGroups(value: unknown): asserts value is Record<string, ElementGroup> {
  if (!isObject(value)) invalid('groups', '分组必须是按 ID 索引的对象')
  for (const [id, group] of Object.entries(value)) {
    if (!isNonBlank(id) || !isObject(group) || group.id !== id
      || !isNonBlank(group.name) || typeof group.collapsed !== 'boolean') {
      invalid(`groups[${id}]`, '分组 ID、名称或折叠状态无效')
    }
  }
}

function checkDocument(value: unknown): asserts value is DocumentSchema {
  if (!isObject(value)) invalid('文档', '根节点必须是对象')
  if (value.schemaVersion !== 1) invalid('schemaVersion', '仅支持版本号为 1 的文档')
  if (!isNonBlank(value.name) || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))) {
    invalid('文档', '缺少有效的文档名称或更新时间')
  }
  const canvas = value.canvas
  if (!isObject(canvas) || !isNonBlank(canvas.background) || !isOneOf(canvas.theme, ['light', 'dark'])
    || typeof canvas.gridEnabled !== 'boolean' || typeof canvas.snapEnabled !== 'boolean'
    || !isNumber(canvas.gridSize) || canvas.gridSize <= 0) {
    invalid('canvas', '画布背景、主题、网格或吸附设置无效')
  }
  checkGroups(value.groups)
  if (!Array.isArray(value.elements)) invalid('elements', '元素列表必须是数组')

  const byId = new Map<string, CanvasElement>()
  const elements: unknown[] = value.elements
  for (const [index, element] of elements.entries()) {
    const path = `elements[${index}]`
    checkElement(element, path)
    if (byId.has(element.id)) invalid(`${path}.id`, `元素 ID「${element.id}」重复`)
    if (element.groupId !== null && !Object.hasOwn(value.groups, element.groupId)) {
      invalid(`${path}.groupId`, `找不到分组「${element.groupId}」`)
    }
    byId.set(element.id, element)
  }
  // Targets may appear above their connectors in the layer stack.
  for (const element of byId.values()) {
    if (element.type !== 'line' && element.type !== 'arrow') continue
    for (const binding of [element.startBinding, element.endBinding]) {
      if (binding === null) continue
      const target = byId.get(binding.elementId)
      if (!target || !isOneOf(target.type, ['rect', 'ellipse', 'diamond'])) {
        invalid(`连线「${element.id}」`, `锚点未指向可连接的图形「${binding.elementId}」`)
      }
    }
  }
}

export function serializeDocument(doc: DocumentSchema): string {
  return JSON.stringify(doc, null, 2)
}

export function deserializeDocument(jsonText: string): ReadResult {
  let data: unknown
  try {
    data = JSON.parse(jsonText)
  } catch {
    return { ok: false, error: 'JSON 格式错误，请检查文件是否完整。' }
  }
  try {
    checkDocument(data)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '文档结构无效。' }
  }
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
