import type {
  AnchorBinding, AnchorSide, ArrowHead, Bounds, CanvasElement, ConnectorElement,
  DocumentSchema, ElementStyle, ExportOptions, FontFamilyKey, Point, ShapeLabel,
} from '../model/types'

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

const normals: Record<AnchorSide, Point> = {
  top: { x: 0, y: -1 }, right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 },
}

const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left']
const STUB = 24

function endpoint(saved: Point, binding: AnchorBinding | null, shapes: Map<string, CanvasElement>) {
  const shape = binding && shapes.get(binding.elementId)
  if (!binding || !shape || !['rect', 'ellipse', 'diamond'].includes(shape.type)) {
    return { position: saved, stub: saved }
  }
  const { cx, cy, cos, sin } = rotation(shape)
  const n = normals[binding.side]
  const dx = n.x * shape.width / 2, dy = n.y * shape.height / 2
  const position = { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos }
  const turns = (Math.round(shape.rotation / 90) % 4 + 4) % 4
  const normal = normals[sides[(sides.indexOf(binding.side) + turns) % 4]]
  return { position, stub: { x: position.x + STUB * normal.x, y: position.y + STUB * normal.y } }
}

const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y

function route(el: ConnectorElement, shapes: Map<string, CanvasElement>): Point[] {
  const { position: start, stub: a } = endpoint(el.startPoint, el.startBinding, shapes)
  const { position: end, stub: b } = endpoint(el.endPoint, el.endBinding, shapes)
  if (el.routeMode === 'straight' || (samePoint(start, end) && samePoint(a, b))) return [start, end]

  const viaX = (x: number) => [{ x, y: a.y }, { x, y: b.y }]
  const viaY = (y: number) => [{ x: a.x, y }, { x: b.x, y }]
  const midX = viaX((a.x + b.x) / 2), midY = viaY((a.y + b.y) / 2)
  if (samePoint(start, a) && samePoint(end, b)) {
    if (a.x === b.x || a.y === b.y) return [a, b]
    return [a, ...(Math.abs(a.x - b.x) >= Math.abs(a.y - b.y) ? midX : midY), b]
  }

  // Match the editor's shortest non-reversing route. Preserve the full stubs
  // even when ports face one another at a distance smaller than 2 * STUB.
  const channels = [
    [{ x: a.x, y: b.y }], [{ x: b.x, y: a.y }], midX, midY,
    viaX(Math.min(a.x, b.x) - STUB), viaX(Math.max(a.x, b.x) + STUB),
    viaY(Math.min(a.y, b.y) - STUB), viaY(Math.max(a.y, b.y) + STUB),
  ]
  let best = [start, end]
  let shortest = Infinity, fewestBends = Infinity
  for (const channel of channels) {
    const points = [start, a, ...channel, b, end].filter((p, i, all) => i === 0 || !samePoint(p, all[i - 1]))
    let length = 0, bends = 0
    for (let i = 1; i < points.length; i++) {
      const dx = points[i].x - points[i - 1].x, dy = points[i].y - points[i - 1].y
      length += Math.abs(dx) + Math.abs(dy)
      if (i < 2) continue
      const dot = dx * (points[i - 1].x - points[i - 2].x) + dy * (points[i - 1].y - points[i - 2].y)
      if (dot < 0) {
        length = Infinity
        break
      }
      if (dot === 0) bends++
    }
    if (Number.isFinite(length) && (length < shortest || (length === shortest && bends < fewestBends))) {
      best = points
      shortest = length
      fewestBends = bends
    }
  }
  return best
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

  markup(): string {
    return this.definitions.size ? `<defs>${Array.from(this.definitions.values()).join('')}</defs>` : ''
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
  align: 'label' | 'left' | 'center' | 'right', weight = 'normal'): string {
  const { cx, cy, rotate } = rotation(el)
  const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle'
  const x = align === 'left' ? el.x : align === 'right' ? el.x + el.width : cx
  const lines = label.text.split(/\r\n?|\n/)
  const lineHeight = 1.35 * label.fontSize
  const firstLineCenterY = align === 'label'
    ? cy - (lines.length - 1) * lineHeight / 2 : el.y + label.fontSize / 2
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

function render(el: CanvasElement, shapes: Map<string, CanvasElement>, bounds: Extents, markers: Markers): string {
  const { x, y, width, height, style } = el
  const { cx, cy, cos, sin, rotate } = rotation(el)
  const hx = width / 2, hy = height / 2
  const radius = paint(style.stroke) === 'none' ? 0 : style.strokeWidth / 2
  let transform = el.rotation ? ` transform="rotate(${num(el.rotation)} ${num(cx)} ${num(cy)})"` : ''
  let body: string
  switch (el.type) {
    case 'rect': {
      const r = Math.max(0, Math.min(el.cornerRadius, hx, hy))
      bounds.add({ x: cx, y: cy }, Math.abs(cos) * (hx - r) + Math.abs(sin) * (hy - r) + r + radius,
        Math.abs(sin) * (hx - r) + Math.abs(cos) * (hy - r) + r + radius)
      body = `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(r)}" ${styleAttributes(style, paint(style.fill))}/>`
      break
    }
    case 'ellipse':
      bounds.add({ x: cx, y: cy }, Math.hypot(hx * cos, hy * sin) + radius, Math.hypot(hx * sin, hy * cos) + radius)
      body = `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(hx)}" ry="${num(hy)}" ${styleAttributes(style, paint(style.fill))}/>`
      break
    case 'diamond': {
      const vertices = [{ x: cx, y }, { x: x + width, y: cy }, { x: cx, y: y + height }, { x, y: cy }]
      for (const p of vertices) bounds.add(rotate(p), radius)
      body = `<polygon points="${vertices.map(p => `${num(p.x)},${num(p.y)}`).join(' ')}" ${styleAttributes(style, paint(style.fill))}/>`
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
      body = `<path d="${smoothPath(points, bounds, radius)}" ${styleAttributes(style, 'none')}/>`
      transform = ''
      break
    }
    case 'line':
    case 'arrow': {
      // Both bound and free connector endpoints are already in world space.
      const points = route(el, shapes)
      for (const p of points) bounds.add(p, radius)
      const n = points.length
      boundHead(bounds, el.startHead, points[0], points[1], radius * 2)
      boundHead(bounds, el.endHead, points[n - 1], points[n - 2], radius * 2)
      const heads = markers.reference(el.startHead, style.stroke, 'start') + markers.reference(el.endHead, style.stroke, 'end')
      const d = points.map((p, i) => (i === 0 ? 'M ' : 'L ') + point(p)).join(' ')
      body = `<path d="${d}" ${styleAttributes(style, 'none')}${heads}/>`
      transform = ''
      break
    }
  }
  if ((el.type === 'rect' || el.type === 'ellipse' || el.type === 'diamond') && el.label) {
    body += textMarkup(el.label, el, bounds, 'label')
  }
  return `<g opacity="${num(style.opacity)}"${transform}>${body}</g>`
}

export function generateCleanSvg(doc: DocumentSchema, selectedIds: string[],
  options: Omit<ExportOptions, 'format' | 'scale'>): string {
  const selection = new Set(selectedIds)
  const shapes = new Map(doc.elements.map(el => [el.id, el]))
  const bounds = new Extents()
  const markers = new Markers()
  const content = doc.elements.filter(el => el.visible && (options.scope === 'all' || selection.has(el.id)))
    .map(el => render(el, shapes, bounds, markers))
  const { x, y, width, height } = bounds.viewport(Number.isFinite(options.padding) ? Math.max(0, options.padding) : 0)
  const background = options.background === 'transparent' ? '' :
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${options.background === 'white' ? '#FFFFFF' : paint(doc.canvas.background)}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="${num(x)} ${num(y)} ${num(width)} ${num(height)}">${markers.markup()}${background}${content.join('')}</svg>`
}
