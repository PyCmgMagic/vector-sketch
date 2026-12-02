import { describe, expect, it } from 'vitest';
import { createDefaultDocument, createElement } from '../core/model/factory';
import type { CanvasElement, DocumentSchema, ElementType, ShapeLabel } from '../core/model/types';
import { searchScene } from '../core/search/sceneSearch';

const label = (text: string): ShapeLabel => ({ text, color: '#111111', fontSize: 18, fontFamily: 'sans' });
const element = (id: string, type: ElementType = 'rect', patch: Partial<CanvasElement> = {}) =>
  createElement(type, { id, name: id, x: 0, y: 0, ...patch });
const scene = (elements: CanvasElement[], groups: DocumentSchema['groups'] = {}): DocumentSchema =>
  ({ ...createDefaultDocument(), elements, groups });
const highlight = (result: ReturnType<typeof searchScene>[number]) =>
  result.text.slice(result.matchStart, result.matchStart + result.matchLength);

describe('画布全文查询', () => {
  it('在图层重命名后仍找到正文，并优先展示正文命中', () => {
    const document = scene([
      element('node', 'rect', { name: '模块 3', label: label('先验证身份，再执行支付校验') }),
      element('note', 'text', { name: '支付校验记录', text: '支付校验通过后进入下一步' }),
    ]);
    const results = searchScene(document, '支付校验');
    expect(results.map(result => [result.elementId, result.fieldLabel, highlight(result)])).toEqual([
      ['node', '节点标签', '支付校验'], ['note', '正文', '支付校验'],
    ]);
    expect(results[0].name).toBe('模块 3');
    expect(results[0].text).toBe('先验证身份，再执行支付校验');
  });

  it('保留原文和首次命中位置，忽略查询首尾空白与大小写', () => {
    const document = scene([element('edge', 'arrow', { label: label(' HTTPS → https → HTTPS ') })]);
    const results = searchScene(document, '  hTtPs\n');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ fieldLabel: '连线标签', text: ' HTTPS → https → HTTPS ', matchStart: 1, matchLength: 5 });
    expect(highlight(results[0])).toBe('HTTPS');
  });

  it('空查询不返回全部对象，也不匹配文档名称等无对应图形的数据', () => {
    const document = { ...scene([element('node')]), name: '唯一的文档名称' };
    expect(searchScene(document, '')).toEqual([]);
    expect(searchScene(document, ' \n\t ')).toEqual([]);
    expect(searchScene(document, '唯一的文档名称')).toEqual([]);
  });

  it('Frame 标题可搜索，成员归属信息优先使用标题', () => {
    const document = scene([
      element('frame', 'frame', { name: '容器 1', label: label('订单子系统') }),
      element('node', 'rect', { frameId: 'frame', label: label('创建订单') }),
    ]);
    const results = searchScene(document, '订单');
    expect(results.map(result => [result.elementId, result.fieldLabel, result.frameName])).toEqual([
      ['frame', '容器标题', undefined], ['node', '节点标签', '订单子系统'],
    ]);
    const withoutTitle = scene([
      element('frame', 'frame', { name: '容器名称', label: label('  ') }),
      document.elements[1],
    ]);
    expect(searchScene(withoutTitle, '创建订单')[0].frameName).toBe('容器名称');
  });

  it('分组名返回组内各元素，正文和名称仍拥有更高命中优先级', () => {
    const group = { id: 'group', name: '认证流程', collapsed: true };
    const document = scene([
      element('body', 'rect', { groupId: group.id, name: '认证流程节点', label: label('认证流程开始') }),
      element('name', 'ellipse', { groupId: group.id, name: '认证流程出口' }),
      element('member', 'diamond', { groupId: group.id }),
      element('other'),
    ], { [group.id]: group });
    expect(searchScene(document, '认证流程').map(result => [result.elementId, result.fieldLabel])).toEqual([
      ['body', '节点标签'], ['name', '名称'], ['member', '分组'],
    ]);
  });

  it('中文与英文类型名都能查找，并返回实际命中的类型文本', () => {
    const document = scene([element('database', 'cylinder'), element('node'), element('container', 'frame')]);
    expect(searchScene(document, '数据库')[0]).toMatchObject({ elementId: 'database', kind: 'cylinder', fieldLabel: '类型', text: '数据库' });
    expect(searchScene(document, 'CYLINDER')[0]).toMatchObject({ elementId: 'database', text: 'cylinder' });
    expect(searchScene(document, '模块容器')[0].elementId).toBe('container');
  });

  it('包含隐藏和锁定对象，但不继承父容器的隐藏锁定状态', () => {
    const document = scene([
      element('frame', 'frame', { name: '目标容器', visible: false, locked: true }),
      element('child', 'rect', { frameId: 'frame', label: label('目标成员') }),
      element('locked', 'text', { text: '目标注释', locked: true }),
      element('hidden', 'line', { label: label('目标连线'), visible: false }),
    ]);
    expect(searchScene(document, '目标').map(result => [result.elementId, result.visible, result.locked])).toEqual([
      ['frame', false, true], ['child', true, false], ['locked', true, true], ['hidden', false, false],
    ]);
  });

  it('按当前 Z 顺序返回，重复词和多字段命中不会复制同一元素', () => {
    const lower = element('lower', 'text', { name: '重复', text: '重复与重复' });
    const upper = element('upper', 'rect', { name: '重复', label: label('重复') });
    expect(searchScene(scene([lower, upper]), '重复').map(result => result.elementId)).toEqual(['lower', 'upper']);
    expect(searchScene(scene([upper, lower]), '重复').map(result => result.elementId)).toEqual(['upper', 'lower']);
  });

  it('Unicode 大小写扩展和 emoji 前缀不会使原文高亮位置错位', () => {
    const document = scene([element('text', 'text', { text: 'İşlem 👩‍💻 API\n尾部' })]);
    const api = searchScene(document, 'api')[0];
    expect(highlight(api)).toBe('API');
    expect(api.matchStart).toBe('İşlem 👩‍💻 '.length);
    expect(highlight(searchScene(document, 'i')[0])).toBe('İ');
    expect(highlight(searchScene(document, '👩‍💻')[0])).toBe('👩‍💻');
  });

  it('只读取输入，查询不会修改场景、折叠状态或额外数据', () => {
    const document = scene([
      element('frame', 'frame', { label: label('业务分区') }),
      element('node', 'rect', { frameId: 'frame', groupId: 'g', label: label('业务入口') }),
    ], { g: { id: 'g', name: '业务组', collapsed: true } });
    const before = structuredClone(document);
    function freeze(value: unknown) {
      if (value === null || typeof value !== 'object') return;
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    freeze(document);
    expect(searchScene(document, '业务')).toHaveLength(2);
    expect(document).toEqual(before);
  });
});
