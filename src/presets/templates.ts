import type {
  AnchorSide, CanvasElement, ColorPalette, ConnectableShapeElement, ConnectorElement,
  DiagramTemplate, ElementGroup, ElementStyle, RouteMode,
} from '../core/model/types'
import { getAnchorWorldPoint } from '../core/connectors/anchors'
import { syncBoundConnectors } from '../core/connectors/router'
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
  box: Box, parent: ElementGroup, color: Swatch, options: { shadow?: boolean; radius?: number } = {},
): ConnectableShapeElement {
  const props = {
    ...base(id, name.replace(/\n/g, ' '), box, parent.id, color.stroke, color.fill),
    label: { text: name, fontFamily: 'sans' as const, fontSize: 16, color: color.textColor },
  }
  if (options.shadow) props.style.shadow = true
  if (type === 'rect') return { ...props, type, cornerRadius: options.radius ?? 10 }
  if (type === 'frame') {
    props.style.strokeDash = 'dashed'
    props.style.strokeWidth = 1
    props.style.fill = color.fill + '66'
    return { ...props, type, cornerRadius: 12 }
  }
  return { ...props, type }
}

function link(
  from: ConnectableShapeElement, fromSide: AnchorSide,
  to: ConnectableShapeElement, toSide: AnchorSide,
  options: {
    text?: string; routeMode?: RouteMode; type?: ConnectorElement['type']
    stroke?: string
  } = {},
): ConnectorElement {
  const start = getAnchorWorldPoint(from, fromSide)
  const end = getAnchorWorldPoint(to, toSide)
  const box: Box = [
    Math.min(start.x, end.x), Math.min(start.y, end.y),
    Math.abs(start.x - end.x), Math.abs(start.y - end.y),
  ]
  return {
    ...base(`${from.id}-to-${to.id}`, `${from.name} → ${to.name}`, box,
      from.groupId === to.groupId ? from.groupId : null, options.stroke ?? '#475569', 'none'),
    type: options.type ?? 'arrow', startPoint: start, endPoint: end, routeMode: options.routeMode ?? 'orthogonal',
    startBinding: { elementId: from.id, side: fromSide },
    endBinding: { elementId: to.id, side: toSide }, startHead: 'none',
    endHead: options.type === 'line' ? 'none' : 'arrow',
    ...(options.text && { label: { text: options.text, fontFamily: 'sans', fontSize: 14, color: options.stroke ?? '#334155' } }),
  }
}

function template(
  id: string, name: string, category: string, description: string,
  groups: ElementGroup[], elements: CanvasElement[],
): DiagramTemplate {
  return {
    id, name, category, description,
    document: {
      schemaVersion: 1, name, updatedAt: '2026-12-02T00:00:00.000Z',
      canvas: { background: '#FFFFFF', theme: 'light', gridEnabled: true, gridSize: 20, snapEnabled: true },
      groups: Object.fromEntries(groups.map((entry) => [entry.id, entry])), elements: syncBoundConnectors(elements),
    },
  }
}

function microservices(): DiagramTemplate {
  const [blue, slate, teal] = swatches('academic-slate')
  const ingress = group('cloud-ingress', '接入网关层')
  const core = group('cloud-core', '核心微服务层')
  const data = group('cloud-data', '数据存储层')
  const frames = [
    node('ingress-frame', ingress.name, 'frame', [40, 40, 216, 344], ingress, slate),
    node('core-frame', core.name, 'frame', [432, 40, 216, 344], core, blue),
    node('data-frame', data.name, 'frame', [824, 40, 216, 344], data, teal),
  ]
  const client = node('cloud-client', '客户端', 'rect', [68, 84, 160, 64], ingress, slate)
  const gateway = node('cloud-gateway', 'API 网关', 'rect', [68, 220, 160, 64], ingress, blue, { shadow: true })
  const order = node('cloud-order', '订单服务', 'rect', [460, 108, 160, 64], core, blue, { shadow: true })
  const catalog = node('cloud-catalog', '商品服务', 'rect', [460, 268, 160, 64], core, blue, { shadow: true })
  const mysql = node('cloud-mysql', 'MySQL 主从', 'cylinder', [852, 100, 160, 80], data, teal)
  const redis = node('cloud-redis', 'Redis 集群', 'cylinder', [852, 260, 160, 80], data, teal)
  return template('microservices-arch', '云原生微服务架构图', '系统架构',
    '追踪请求从网关到订单数据库和商品缓存的两条路径。', [ingress, core, data], [
      ...frames, link(client, 'bottom', gateway, 'top', { text: 'HTTPS' }),
      link(gateway, 'right', order, 'left', { text: 'gRPC', routeMode: 'curved' }),
      link(gateway, 'bottom', catalog, 'left', { routeMode: 'curved' }),
      link(order, 'right', mysql, 'left', { text: 'SQL' }),
      link(catalog, 'right', redis, 'left', { text: 'Cache' }),
      client, gateway, order, catalog, mysql, redis,
    ])
}

function transformer(): DiagramTemplate {
  const [blue, , green, violet] = swatches('nature-vivid')
  const inputs = group('model-inputs', '输入表示')
  const encoder = group('model-encoder', '编码器块')
  const frame = node('encoder-frame', '编码器块 · Encoder Block × N', 'frame', [108, 244, 640, 512], encoder, violet)
  const embed = node('model-embed', '输入嵌入', 'rect', [150, 40, 170, 60], inputs, blue)
  const position = node('model-position', '位置编码', 'rect', [343, 40, 170, 60], inputs, blue)
  const sum = node('model-sum', '向量相加', 'rect', [320, 156, 216, 60], inputs, green)
  const attention = node('encoder-attention', '多头注意力\nMulti-Head Attention', 'rect', [320, 284, 216, 68], encoder, blue)
  const norm1 = node('encoder-norm1', '相加与归一化 · Add & Norm', 'rect', [316, 412, 224, 64], encoder, green)
  const ffn = node('encoder-ffn', '前馈网络 · FFN', 'rect', [320, 536, 216, 64], encoder, blue)
  const norm2 = node('encoder-norm2', '相加与归一化 · Add & Norm', 'rect', [316, 660, 224, 64], encoder, green)
  const residual = { text: 'Residual', routeMode: 'curved', stroke: violet.stroke } as const
  return template('transformer-arch', 'Transformer 核心结构原理图', '科研学术',
    '输入表示经过多头注意力与前馈网络，两条残差连接分别汇入归一化层。', [inputs, encoder], [
      frame, link(embed, 'bottom', sum, 'left'), link(position, 'bottom', sum, 'top'),
      link(sum, 'bottom', attention, 'top'), link(attention, 'bottom', norm1, 'top'),
      link(norm1, 'bottom', ffn, 'top'), link(ffn, 'bottom', norm2, 'top'),
      link(sum, 'right', norm1, 'right', residual), link(norm1, 'left', norm2, 'left', residual),
      embed, position, sum, attention, norm1, ffn, norm2,
    ])
}

function algorithmFlow(): DiagramTemplate {
  const [blue, slate, teal, amber] = swatches('academic-slate')
  const setup = group('fit-setup', '参数准备')
  const loop = group('fit-loop', '梯度迭代')
  const result = group('fit-result', '输出与评估')
  const start = node('fit-start', '开始', 'ellipse', [44, 68, 124, 64], setup, teal)
  const input = node('fit-input', '输入样本与初值', 'parallelogram', [244, 68, 200, 64], setup, blue)
  const step = node('fit-step', '计算梯度并更新参数', 'rect', [548, 68, 204, 64], loop, slate)
  const decision = node('fit-decision', '误差达标？', 'diamond', [554, 234, 192, 112], loop, amber)
  const output = node('fit-output', '输出最优参数', 'parallelogram', [244, 258, 200, 64], result, blue)
  const report = node('fit-report', '评估报告', 'document', [260, 402, 136, 76], result, slate)
  const end = node('fit-end', '结束', 'ellipse', [44, 408, 124, 64], result, teal)
  return template('algorithm-flow', '算法执行流程图', '算法流程',
    '沿梯度更新参数，误差达标后输出最优参数与评估报告。', [setup, loop, result], [
      link(start, 'right', input, 'left'), link(input, 'right', step, 'left'),
      link(step, 'bottom', decision, 'top', { text: '迭代收敛' }),
      link(decision, 'right', step, 'right', { text: 'No' }), link(decision, 'left', output, 'right', { text: 'Yes' }),
      link(output, 'bottom', report, 'top'), link(report, 'left', end, 'right'),
      start, input, step, decision, output, report, end,
    ])
}

function experimentPipeline(): DiagramTemplate {
  const [blue, red, green, violet] = swatches('nature-vivid')
  const source = group('exp-input', '数据来源')
  const processing = group('exp-process', '样本处理')
  const evaluation = group('exp-eval', '评估与产出')
  const dataset = node('exp-data', '原始数据集', 'cylinder', [40, 72, 160, 80], source, blue)
  const clean = node('exp-clean', '清洗归一化', 'rect', [272, 72, 160, 80], processing, green)
  const features = node('exp-features', '特征提取', 'rect', [504, 72, 160, 80], processing, green)
  const model = node('exp-model', '模型对比评估', 'rect', [736, 72, 160, 80], evaluation, violet)
  const report = node('exp-report', '实验报告', 'document', [968, 72, 160, 80], evaluation, red)
  return template('experiment-pipeline', '实验数据处理与评估管线', '科研学术',
    '按处理顺序展示样本清洗、特征提取和对比实验的报告产出。', [source, processing, evaluation], [
      link(dataset, 'right', clean, 'left'), link(clean, 'right', features, 'left'),
      link(features, 'right', model, 'left'), link(model, 'right', report, 'left'),
      dataset, clean, features, model, report,
    ])
}

function orderStateMachine(): DiagramTemplate {
  const [blue, slate, teal, amber] = swatches('academic-slate')
  const active = group('pay-active', '支付处理')
  const settled = group('pay-final', '结算结果')
  const pill = { radius: 32 }
  const pending = node('pay-pending', '待支付', 'rect', [64, 80, 160, 64], active, slate, pill)
  const paying = node('pay-processing', '支付中', 'rect', [424, 156, 160, 64], active, blue, pill)
  const paid = node('pay-done', '已完成', 'rect', [784, 80, 160, 64], settled, teal, pill)
  const cancelled = node('pay-cancelled', '已取消', 'rect', [124, 380, 160, 64], settled, slate, pill)
  const refund = node('pay-refunded', '已退款', 'rect', [724, 380, 160, 64], settled, amber, pill)
  return template('order-state-machine', '订单支付状态流转图', '工程建模',
    '标明支付成功、失败退回、超时关闭与退款各自触发的状态迁移。', [active, settled], [
      link(pending, 'right', paying, 'left', { routeMode: 'curved', text: '发起支付' }),
      link(paying, 'right', paid, 'left', { routeMode: 'curved', text: '回调成功' }),
      link(pending, 'bottom', cancelled, 'top', { routeMode: 'curved', text: '超时关闭' }),
      link(paid, 'bottom', refund, 'top', { routeMode: 'curved', text: '申请退款' }),
      link(paying, 'top', pending, 'top', { routeMode: 'curved', text: '支付失败' }),
      pending, paying, paid, cancelled, refund,
    ])
}

function courseER(): DiagramTemplate {
  const [blue, , teal, amber] = swatches('academic-slate')
  const enrollment = group('er-enrollment', '学生选修')
  const teaching = group('er-teaching', '课程授课')
  const student = node('er-student', '学生', 'rect', [40, 84, 144, 64], enrollment, blue)
  const enroll = node('er-enroll', '选修', 'diamond', [296, 64, 144, 104], enrollment, amber)
  const course = node('er-course', '课程', 'rect', [552, 84, 144, 64], teaching, blue)
  const teach = node('er-teach', '授课', 'diamond', [808, 64, 144, 104], teaching, amber)
  const teacher = node('er-teacher', '教师', 'rect', [1064, 84, 144, 64], teaching, blue)
  const grades = node('er-grades', '成绩归档库', 'cylinder', [286, 298, 164, 84], enrollment, teal)
  const relation = { type: 'line', routeMode: 'straight' } as const
  return template('course-er-diagram', '教务选课系统 E-R 关系图', '工程建模',
    '学生与课程多对多选修，教师与课程一对多授课，选修成绩统一归档。', [enrollment, teaching], [
      link(student, 'right', enroll, 'left', { ...relation, text: 'M:N' }),
      link(enroll, 'right', course, 'left', relation), link(course, 'right', teach, 'left', relation),
      link(teacher, 'left', teach, 'right', { ...relation, text: '1:N' }),
      link(enroll, 'bottom', grades, 'top', { text: '成绩归档' }),
      student, enroll, course, teach, teacher, grades,
    ])
}

export const DIAGRAM_TEMPLATES: DiagramTemplate[] = [
  microservices(), transformer(), algorithmFlow(), experimentPipeline(), orderStateMachine(), courseER(),
]
