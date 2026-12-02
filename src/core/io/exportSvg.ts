import type {
  ArrowHead, Bounds, CanvasElement,
  DocumentSchema, ElementStyle, ExportOptions, FontFamilyKey, Point, ShapeLabel,
} from '../model/types'
import { computeConnectorBounds, computeConnectorPathPoints, connectorPathFromPoints } from '../connectors/router'
import { isConnectableShape } from '../connectors/anchors'
import { cylinderCapRadius, cylinderPaths, documentPath, parallelogramSkew } from '../geometry/shapes'

import { imageSourceError } from '../model/imageSource'
import { grayscalePaint, toGrayscaleDocument } from './grayscale'

export const FONT_FAMILY_STACKS: Record<FontFamilyKey, string> = {
  sans: 'Arial, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
  serif: 'Georgia, "Songti SC", SimSun, serif',
  mono: 'Consolas, "Liberation Mono", "Microsoft YaHei", monospace',
}

const num = (value: number) => String(Number(value.toFixed(6)))
const point = (p: Point) => `${num(p.x)} ${num(p.y)}`
const middle = (a: number, b: number) => a + (b - a) / 2

function escapeXml(value: string): string {
  // XML 1.0 excludes isolated surrogates and most ASCII control characters.
  const legal = Array.from(value, char => {
    const n = char.codePointAt(0)!
    return n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0xd7ff)
      || (n >= 0xe000 && n <= 0xfffd) || n > 0xffff ? char : '\uFFFD'
  }).join('')
  return legal.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;')
}

// A paint field represents a color. Keep exported files self-contained even
// when the imported field contains an SVG paint-server URL or CSS variable.
function paint(value: string): string {
  const color = value.trim()
  return /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([a-z\d%.,+\s/-]*\))$/i.test(color)
    ? color : 'none'
}

class Extents {
  left = Infinity
  top = Infinity
  right = -Infinity
  bottom = -Infinity

  add(p: Point, dx = 0, dy = dx) {
    this.left = Math.min(this.left, p.x - dx)
    this.right = Math.max(this.right, p.x + dx)
    this.top = Math.min(this.top, p.y - dy)
    this.bottom = Math.max(this.bottom, p.y + dy)
  }

  viewport(padding: number): Bounds {
    if (this.left === Infinity) return { x: 0, y: 0, width: 400, height: 300 }
    return {
      x: this.left - padding, y: this.top - padding,
      width: Math.max(1, this.right - this.left + 2 * padding),
      height: Math.max(1, this.bottom - this.top + 2 * padding),
    }
  }
}

function rotation(el: CanvasElement) {
  const radians = (el.rotation % 360) * Math.PI / 180
  const cos = el.rotation % 90 === 0 ? Math.round(Math.cos(radians)) : Math.cos(radians)
  const sin = el.rotation % 90 === 0 ? Math.round(Math.sin(radians)) : Math.sin(radians)
  const cx = el.x + el.width / 2
  const cy = el.y + el.height / 2
  const rotate = ({ x, y }: Point): Point => ({
    x: cx + (x - cx) * cos - (y - cy) * sin,
    y: cy + (x - cx) * sin + (y - cy) * cos,
  })
  return { cos, sin, cx, cy, rotate }
}

function styleAttributes(style: ElementStyle, fill: string): string {
  const width = style.strokeWidth
  const dash = style.strokeDash === 'dashed' ? `${num(4 * width)} ${num(2 * width)}`
    : style.strokeDash === 'dotted' ? `0 ${num(2 * width)}` : null
  return `fill="${fill}" stroke="${paint(style.stroke)}" stroke-width="${num(width)}" stroke-linecap="round" stroke-linejoin="round"`
    + (dash ? ` stroke-dasharray="${dash}"` : '')
}

class Markers {
  private definitions = new Map<string, string>()

  reference(head: ArrowHead, stroke: string, end: 'start' | 'end'): string {
    if (head === 'none') return ''
    const color = paint(stroke)
    const key = color.toLowerCase().replace(/^#([\da-f]{3,4})$/, (_, hex: string) =>
      '#' + Array.from(hex, digit => digit + digit).join(''))
    // Color-derived IDs also work with several inline SVGs in one document.
    // Encode functional colors rather than losing distinguishing punctuation.
    const suffix = key.startsWith('#') ? key.slice(1)
      : 'c-' + Array.from(key, char => char.charCodeAt(0).toString(16)).join('-')
    const id = `vd-${head}-${suffix}`
    if (!this.definitions.has(id)) {
      const glyph = head === 'arrow'
        ? `viewBox="-8 -3 8 6" markerWidth="8" markerHeight="6"><path d="M -8 -3 L 0 0 L -8 3 Z" fill="${color}"/>`
        : `viewBox="-2 -2 4 4" markerWidth="4" markerHeight="4"><circle r="2" fill="${color}"/>`
      this.definitions.set(id, `<marker id="${id}" markerUnits="strokeWidth" orient="auto-start-reverse" refX="0" refY="0" ${glyph}</marker>`)
    }
    return ` marker-${end}="url(#${id})"`
  }

  markup(shadow: boolean, monochrome: boolean): string {
    const shadowColor = monochrome ? grayscalePaint('#0F172A') : '#0F172A'
    const filter = shadow
      ? `<filter id="vd-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="${shadowColor}" flood-opacity="0.12"/></filter>` : ''
    const defs = filter + Array.from(this.definitions.values()).join('')
    return defs ? `<defs>${defs}</defs>` : ''
  }
}

function boundHead(bounds: Extents, head: ArrowHead, p: Point, neighbor: Point, width: number) {
  if (head === 'dot') bounds.add(p, 2 * width)
  if (head !== 'arrow') return
  const dx = p.x - neighbor.x, dy = p.y - neighbor.y
  const length = Math.hypot(dx, dy)
  if (length === 0) {
    bounds.add(p, Math.hypot(8, 3) * width)
    return
  }
  const ux = dx / length * width, uy = dy / length * width
  for (const side of [-3, 3]) {
    bounds.add({ x: p.x - 8 * ux - side * uy, y: p.y - 8 * uy + side * ux })
  }
}

function smoothPath(points: Point[], bounds: Extents, strokeRadius: number): string {
  if (!points.length) return ''
  let start = points[0]
  bounds.add(start, strokeRadius)
  const path = [`M ${point(start)}`]
  for (let i = 1; i < points.length - 1; i++) {
    const control = points[i], next = points[i + 1]
    const end = { x: middle(control.x, next.x), y: middle(control.y, next.y) }
    path.push(`Q ${point(control)} ${point(end)}`)
    bounds.add(end, strokeRadius)
    // Interior extrema of a quadratic, evaluated after world rotation.
    for (const axis of ['x', 'y'] as const) {
      const t = (start[axis] - control[axis]) / (start[axis] - 2 * control[axis] + end[axis])
      if (t > 0 && t < 1) {
        const a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t ** 2
        bounds.add({ x: a * start.x + b * control.x + c * end.x,
          y: a * start.y + b * control.y + c * end.y }, strokeRadius)
      }
    }
    start = end
  }
  const last = points[points.length - 1]
  bounds.add(last, strokeRadius)
  path.push(`L ${point(last)}`)
  return path.join(' ')
}

// No DOM/font metrics are available to the pure exporter. Estimate overflow
// using em advances, retaining the document box and the font's natural glyphs.
function textAdvance(line: string, label: ShapeLabel): number {
  let em = 0
  for (const char of line) {
    if (/[\p{M}\p{Cf}]/u.test(char)) continue
    if (char.codePointAt(0)! >= 0x2e80) em += 1
    else if (label.fontFamily === 'mono') em += 0.64
    else if (/[ilIj.,:;!'|\s]/.test(char)) em += 0.33
    else if (/[MW@%]/.test(char)) em += 1
    else if (/[A-Z]/.test(char)) em += 0.76
    else em += 0.64
  }
  return em * label.fontSize
}

function textMarkup(label: ShapeLabel, el: CanvasElement, bounds: Extents,
  align: 'label' | 'left' | 'center' | 'right', weight = 'normal', center?: Point): string {
  const { cx, cy, rotate } = rotation(el)
  const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle'
  const x = align === 'left' ? el.x : align === 'right' ? el.x + el.width : (center?.x ?? cx)
  const lines = label.text.split(/\r\n?|\n/)
  const lineHeight = 1.35 * label.fontSize
  const firstLineCenterY = align === 'label'
    ? (center?.y ?? cy) - (lines.length - 1) * lineHeight / 2 : el.y + label.fontSize / 2
  const spans = lines.map((line, i) => {
    const width = textAdvance(line, label)
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
    const centerY = firstLineCenterY + i * lineHeight
    for (const px of [left, left + width]) {
      for (const py of [centerY - label.fontSize / 2, centerY + label.fontSize / 2]) {
        bounds.add(rotate({ x: px, y: py }))
      }
    }
    return `<tspan x="${num(x)}" dy="${i ? '1.35em' : '0'}">${escapeXml(line || ' ')}</tspan>`
  })
  return `<text x="${num(x)}" y="${num(firstLineCenterY)}" text-anchor="${anchor}" dominant-baseline="central" xml:space="preserve" font-family="${escapeXml(FONT_FAMILY_STACKS[label.fontFamily])}" font-size="${num(label.fontSize)}" font-weight="${weight}" fill="${paint(label.color)}">${spans.join('')}</text>`
}

function labelCapsule(label: ShapeLabel, el: CanvasElement, bounds: Extents, position: Point,
  align: 'center' | 'top-left', background: string): string {
  const lines = label.text.split(/\r\n?|\n/)
  const width = lines.reduce((max, line) => Math.max(max, textAdvance(line, label)), 0) + 16
  const height = label.fontSize + (lines.length - 1) * 1.35 * label.fontSize + 8
  const x = align === 'center' ? position.x - width / 2 : position.x
  const y = align === 'center' ? position.y - height / 2 : position.y
  const { rotate } = rotation(el)
  for (const px of [x, x + width]) {
    for (const py of [y, y + height]) bounds.add(rotate({ x: px, y: py }))
  }
  const rect = `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(height / 2)}" fill="${paint(background)}"/>`
  return rect + textMarkup(label, el, bounds, 'label', 'normal', { x: x + width / 2, y: y + height / 2 })
}

function render(el: CanvasElement, shapes: Map<string, CanvasElement>, bounds: Extents, markers: Markers, background: string): string {
  const { x, y, width, height, style } = el
  const { cx, cy, cos, sin, rotate } = rotation(el)
  const hx = width / 2, hy = height / 2
  const radius = paint(style.stroke) === 'none' ? 0 : style.strokeWidth / 2
  let transform = el.rotation ? ` transform="rotate(${num(el.rotation)} ${num(cx)} ${num(cy)})"` : ''
  let body: string
  let flatPath = false
  switch (el.type) {
    case 'frame':
    case 'rect': {
      const r = Math.max(0, Math.min(el.cornerRadius, hx, hy))
      bounds.add({ x: cx, y: cy }, Math.abs(cos) * (hx - r) + Math.abs(sin) * (hy - r) + r + radius,
        Math.abs(sin) * (hx - r) + Math.abs(cos) * (hy - r) + r + radius)
      body = `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(r)}" ${styleAttributes(style, paint(style.fill))}/>`
      if (el.type === 'frame') {
        const label: ShapeLabel = {
          fontFamily: 'sans', fontSize: 14, color: style.stroke, ...el.label, text: el.label?.text || el.name,
        }
        body += labelCapsule(label, el, bounds, { x: x + 12, y: y - 10 }, 'top-left', background)
      }
      break
    }
    case 'ellipse':
      bounds.add({ x: cx, y: cy }, Math.hypot(hx * cos, hy * sin) + radius, Math.hypot(hx * sin, hy * cos) + radius)
      body = `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(hx)}" ry="${num(hy)}" ${styleAttributes(style, paint(style.fill))}/>`
      break
    case 'parallelogram':
    case 'diamond': {
      const skew = el.type === 'parallelogram' ? parallelogramSkew(width, el.skewRatio) : 0
      const vertices = el.type === 'diamond'
        ? [{ x: cx, y }, { x: x + width, y: cy }, { x: cx, y: y + height }, { x, y: cy }]
        : [{ x: x + skew, y }, { x: x + width, y }, { x: x + width - skew, y: y + height }, { x, y: y + height }]
      for (const p of vertices) bounds.add(rotate(p), radius)
      body = `<polygon points="${vertices.map(p => `${num(p.x)},${num(p.y)}`).join(' ')}" ${styleAttributes(style, paint(style.fill))}/>`
      break
    }
    case 'cylinder':
    case 'document': {
      const right = x + width, bottom = y + height
      for (const px of [x, right]) {
        for (const py of [y, bottom]) bounds.add(rotate({ x: px, y: py }), radius)
      }
      if (el.type === 'cylinder') {
        const { outer, inner } = cylinderPaths(el, num)
        body = `<path d="${outer}" ${styleAttributes(style, paint(style.fill))}/><path d="${inner}" ${styleAttributes(style, 'none')}/>`
      } else {
        const d = documentPath(el, num)
        body = `<path d="${d}" ${styleAttributes(style, paint(style.fill))}/>`
      }
      break
    }
    case 'image': {
      for (const px of [x, x + width]) {
        for (const py of [y, y + height]) bounds.add(rotate({ x: px, y: py }))
      }
      const error = imageSourceError(el.src)
      if (error) throw new Error(error)
      // A validated data URL has no XML attribute delimiters.
      body = `<image x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" preserveAspectRatio="none" href="${el.src}"/>`
      break
    }
    case 'text': {
      for (const px of [x, x + width]) {
        for (const py of [y, y + height]) bounds.add(rotate({ x: px, y: py }))
      }
      body = textMarkup(el, el, bounds, el.textAlign, el.fontWeight)
      break
    }
    case 'freehand': {
      const points = el.points.map(p => rotate({ x: x + p.x, y: y + p.y }))
      flatPath = points.every(p => p.x === points[0].x) || points.every(p => p.y === points[0].y)
      body = `<path d="${smoothPath(points, bounds, radius)}" ${styleAttributes(style, 'none')}/>`
      transform = ''
      break
    }
    case 'line':
    case 'arrow': {
      // Both bound and free connector endpoints are already in world space.
      const points = computeConnectorPathPoints(el, shapes)
      const routeBounds = computeConnectorBounds(points, el.routeMode)
      flatPath = routeBounds.width === 0 || routeBounds.height === 0
      bounds.add({ x: routeBounds.x, y: routeBounds.y }, radius)
      bounds.add({ x: routeBounds.x + routeBounds.width, y: routeBounds.y + routeBounds.height }, radius)
      const n = points.length
      boundHead(bounds, el.startHead, points[0], points[1] ?? points[0], radius * 2)
      boundHead(bounds, el.endHead, points[n - 1], points[n - 2] ?? points[0], radius * 2)
      const heads = markers.reference(el.startHead, style.stroke, 'start') + markers.reference(el.endHead, style.stroke, 'end')
      const { d, midpoint } = connectorPathFromPoints(el.routeMode, points)
      body = `<path d="${d}" ${styleAttributes(style, 'none')}${heads}/>`
      if (el.label?.text.trim()) {
        body += labelCapsule(el.label, { ...el, rotation: 0 }, bounds, midpoint, 'center', background)
      }
      transform = ''
      break
    }
  }
  if (isConnectableShape(el) && el.type !== 'frame' && el.label) {
    const center = el.type === 'cylinder' ? { x: cx, y: cy + 0.7 * cylinderCapRadius(height) } : undefined
    body += textMarkup(el.label, el, bounds, 'label', 'normal', center)
  }
  const filter = style.shadow ? ' filter="url(#vd-shadow)"' : ''
  if (style.shadow && flatPath) {
    // A percentage filter on a zero-area SVG object bounding box hides its
    // source graphic. Give the group a transparent footprint in world space.
    const margin = 22
    body = `<rect x="${num(bounds.left - margin)}" y="${num(bounds.top - margin)}" width="${num(bounds.right - bounds.left + 2 * margin)}" height="${num(bounds.bottom - bounds.top + 2 * margin)}" fill="transparent"/>` + body
  }
  return `<g opacity="${num(style.opacity)}"${transform}${filter}>${body}</g>`
}

export function generateCleanSvg(source: DocumentSchema, selectedIds: string[],
  options: Omit<ExportOptions, 'format' | 'scale'>): string {
  const monochrome = options.colorMode === 'grayscale'
  const doc = monochrome ? toGrayscaleDocument(source) : source
  const selection = new Set(selectedIds)
  const shapes = new Map(doc.elements.map(el => [el.id, el]))
  const bounds = new Extents()
  const markers = new Markers()
  const visible = doc.elements.filter(el => el.visible && (options.scope === 'all' || selection.has(el.id)))
  const content = visible.map(el => {
    if (!el.style.shadow) return render(el, shapes, bounds, markers, doc.canvas.background)
    const local = new Extents()
    const svg = render(el, shapes, local, markers, doc.canvas.background)
    // Include the visible footprint of the six-pixel blur and its four-pixel offset.
    bounds.add({ x: local.left - 22, y: local.top - 22 })
    bounds.add({ x: local.right + 22, y: local.bottom + 22 })
    return svg
  })
  const { x, y, width, height } = bounds.viewport(Number.isFinite(options.padding) ? Math.max(0, options.padding) : 0)
  const background = options.background === 'transparent' ? '' :
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${options.background === 'white' ? '#FFFFFF' : paint(doc.canvas.background)}"/>`
  const viewport = `x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}"`
  // Use the export viewport in world units: a horizontal line or single point has
  // no object bounding box. Keep the artwork editable, including markers and text.
  const grayFilter = monochrome
    ? `<defs><filter id="vd-grayscale" filterUnits="userSpaceOnUse" ${viewport} color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/></filter></defs>` : ''
  const artwork = background + content.join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="${num(x)} ${num(y)} ${num(width)} ${num(height)}">${markers.markup(visible.some(el => el.style.shadow), monochrome)}${grayFilter}${monochrome ? `<g filter="url(#vd-grayscale)">${artwork}</g>` : artwork}</svg>`
}
