import type {
  AnchorSide, CanvasElement, ColorPalette, ConnectableShapeElement, ConnectorElement,
  DiagramTemplate, ElementGroup, ElementStyle, Point, RectElement, TextElement,
} from '../core/model/types'
import { COLOR_PALETTES } from './palettes'

type Box = [x: number, y: number, width: number, height: number]
type Swatch = ColorPalette['swatches'][number]

function swatches(paletteId: string): Swatch[] {
  const palette = COLOR_PALETTES.find(({ id }) => id === paletteId)
  if (!palette) throw new Error(`模板配色缺失：${paletteId}`)
  return palette.swatches
}

function group(id: string, name: string): ElementGroup {
  return { id, name, collapsed: false }
}

function base(id: string, name: string, box: Box, groupId: string | null, stroke: string, fill: string) {
  const [x, y, width, height] = box
  const style: ElementStyle = { stroke, fill, strokeWidth: 2, strokeDash: 'solid', opacity: 1 }
  return { id, name, x, y, width, height, rotation: 0, groupId, visible: true, locked: false, style }
}

function node(
  id: string, name: string, type: ConnectableShapeElement['type'],
  box: Box, parent: ElementGroup, color: Swatch,
): ConnectableShapeElement {
  const props = {
    ...base(id, name, box, parent.id, color.stroke, color.fill),
    label: { text: name, fontFamily: 'sans' as const, fontSize: 16, color: color.textColor },
  }
  if (type === 'rect') return { ...props, type, cornerRadius: 8 }
  return { ...props, type }
}

function caption(
  id: string, text: string, box: Box, parent: ElementGroup, color: Swatch,
): TextElement {
  return {
    ...base(id, text, box, parent.id, 'none', 'none'),
    type: 'text', text, fontFamily: 'sans', fontSize: 16, fontWeight: 'bold',
    textAlign: 'center', color: color.textColor,
  }
}

// Built-in nodes start unrotated. Deriving endpoints from their boxes keeps
// saved coordinates and bindings in agreement when the layout is adjusted.
function anchor(node: ConnectableShapeElement, side: AnchorSide): Point {
  const { x, y, width, height } = node
  switch (side) {
    case 'top': return { x: x + width / 2, y }
    case 'right': return { x: x + width, y: y + height / 2 }
    case 'bottom': return { x: x + width / 2, y: y + height }
    case 'left': return { x, y: y + height / 2 }
  }
}

function link(
  from: ConnectableShapeElement, fromSide: AnchorSide,
  to: ConnectableShapeElement, toSide: AnchorSide,
): ConnectorElement {
  const start = anchor(from, fromSide)
  const end = anchor(to, toSide)
  const box: Box = [
    Math.min(start.x, end.x), Math.min(start.y, end.y),
    Math.abs(start.x - end.x), Math.abs(start.y - end.y),
  ]
  return {
    ...base(`${from.id}-to-${to.id}`, `${from.name} → ${to.name}`, box,
      from.groupId === to.groupId ? from.groupId : null, '#334155', 'none'),
    type: 'arrow', startPoint: start, endPoint: end, routeMode: 'orthogonal',
    startBinding: { elementId: from.id, side: fromSide },
    endBinding: { elementId: to.id, side: toSide }, startHead: 'none', endHead: 'arrow',
  }
}

function template(
  id: string, name: string, category: string, description: string,
  groups: ElementGroup[], elements: CanvasElement[],
): DiagramTemplate {
  return {
    id, name, category, description,
    document: {
      schemaVersion: 1, name, updatedAt: '2026-12-01T00:00:00.000Z',
      canvas: { background: '#FFFFFF', theme: 'light', gridEnabled: true, gridSize: 20, snapEnabled: true },
      groups: Object.fromEntries(groups.map((entry) => [entry.id, entry])), elements,
    },
  }
}

function webArchitecture(): DiagramTemplate {
  const [blue, slate, teal] = swatches('academic-slate')
  const ui = group('web-ui', '表示层')
  const api = group('web-api', '业务层')
  const data = group('web-data', '数据层')
  const search = node('web-search', '课程检索页', 'rect', [40, 92, 172, 64], ui, blue)
  const upload = node('web-upload', '作业上传页', 'rect', [40, 200, 172, 64], ui, blue)
  const catalog = node('web-catalog', '课程查询服务', 'rect', [296, 92, 172, 64], api, slate)
  const files = node('web-files', '附件管理服务', 'rect', [296, 200, 172, 64], api, slate)
  const db = node('web-db', '课程数据库', 'rect', [552, 92, 172, 64], data, teal)
  const blobs = node('web-objects', '作业对象存储', 'rect', [552, 200, 172, 64], data, teal)

  return template('web-three-tier', 'Web 三层系统架构图', '系统架构',
    '展示课程检索与作业上传两条请求路径。', [ui, api, data], [
      link(search, 'right', catalog, 'left'), link(catalog, 'right', db, 'left'),
      link(upload, 'right', files, 'left'), link(files, 'right', blobs, 'left'),
      caption('web-ui-title', ui.name, [40, 40, 172, 28], ui, blue),
      caption('web-api-title', api.name, [296, 40, 172, 28], api, slate),
      caption('web-data-title', data.name, [552, 40, 172, 28], data, teal),
      search, upload, catalog, files, db, blobs,
    ])
}

function algorithmFlow(): DiagramTemplate {
  const [white, gray, decision] = swatches('minimal-ink')
  const setup = group('sum-setup', '初始化')
  const loop = group('sum-loop', '累加循环')
  const result = group('sum-result', '结果输出')
  const start = node('sum-start', '开始', 'ellipse', [288, 32, 144, 52], setup, white)
  const init = node('sum-init', 'i ← 0，S ← 0', 'rect', [270, 140, 180, 60], setup, gray)
  const test = node('sum-condition', 'i < n？', 'diamond', [270, 256, 180, 100], loop, decision)
  const add = node('sum-add', 'S ← S + A[i]', 'rect', [546, 276, 168, 60], loop, gray)
  const next = node('sum-next', 'i ← i + 1', 'rect', [546, 412, 168, 60], loop, gray)
  const output = node('sum-output', '输出 S', 'rect', [36, 276, 144, 60], result, gray)
  const end = node('sum-end', '结束', 'ellipse', [36, 416, 144, 52], result, white)

  return template('algorithm-flow', '算法执行流程图', '算法流程',
    '遍历长度为 n 的数组 A，累加各项并输出总和。', [setup, loop, result], [
      link(start, 'bottom', init, 'top'), link(init, 'bottom', test, 'top'),
      link(test, 'right', add, 'left'), link(add, 'bottom', next, 'top'),
      link(next, 'left', test, 'bottom'), link(test, 'left', output, 'right'),
      link(output, 'bottom', end, 'top'),
      start, init, test, add, next, output, end,
      caption('sum-yes', 'Yes', [466, 270, 64, 24], loop, gray),
      caption('sum-no', 'No', [193, 270, 64, 24], result, gray),
    ])
}

function signalProcessing(): DiagramTemplate {
  const [blue, red, green, violet] = swatches('nature-vivid')
  const source = group('signal-inputs', '采样输入')
  const processing = group('signal-processing', '信号预处理')
  const stats = group('signal-statistics', '统计输出')
  const sample = node('signal-sample', '采集电压序列', 'rect', [40, 120, 152, 64], source, blue)
  const correct = node('signal-correct', '扣除基线', 'rect', [280, 120, 152, 64], processing, red)
  const smooth = node('signal-smooth', '滑动平均', 'rect', [520, 120, 152, 64], processing, green)
  const peak = node('signal-peak', '提取峰值', 'rect', [760, 120, 152, 64], stats, violet)
  const frame: RectElement = {
    ...base('signal-frame', '预处理分组框', [244, 48, 464, 168], processing.id, red.stroke, 'none'),
    type: 'rect', cornerRadius: 12,
  }
  frame.style.strokeDash = 'dashed'
  frame.style.strokeWidth = 1

  return template('experiment-pipeline', '实验数据处理原理图', '实验原理',
    '从电压采样开始，经基线校正和滑动平均得到峰值。', [source, processing, stats], [
      frame, link(sample, 'right', correct, 'left'), link(correct, 'right', smooth, 'left'),
      link(smooth, 'right', peak, 'left'), sample, correct, smooth, peak,
      caption('signal-frame-title', processing.name, [280, 64, 392, 28], processing, red),
    ])
}

export const DIAGRAM_TEMPLATES: DiagramTemplate[] = [
  webArchitecture(), algorithmFlow(), signalProcessing(),
]
