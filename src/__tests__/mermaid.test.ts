import { describe, expect, it } from 'vitest';
import { useEditorStore } from '../store/useEditorStore';
import { createElement as reactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ElementRenderer } from '../components/Canvas/ElementRenderer';
import { generateCleanSvg } from '../core/io/exportSvg';
import { createDefaultDocument } from '../core/model/factory';
import { getUnionBounds } from '../core/geometry/bounds';
import type { ConnectorElement } from '../core/model/types';
import { isConnectableShape } from '../core/connectors/anchors';
import { layoutFlowchart } from '../core/mermaid/layout';
import { layoutElementText } from '../core/text/layout';
import { parseFlowchart } from '../core/mermaid/parse';

describe('Mermaid 流程图子集', () => {
  it.each([
    ['A[收件]', 'rectangle'], ['A(归档)', 'rounded'], ['A{通过？}', 'decision'], ['A[(存储)]', 'database'],
  ])('读取节点 %s', (notation, shape) => {
    expect(parseFlowchart('flowchart LR\n' + notation).nodes[0].shape).toBe(shape);
  });
  it('保留引用中的分隔符与普通文本', () => {
    expect(parseFlowchart('flowchart TD; A["x]; %%"] -->|"yes|ok"| B').nodes[0].text).toBe('x]; %%');
  });
  it('将节点与边标签的 br 转成换行，并保留其他文本', () => {
    const graph = parseFlowchart('flowchart LR; A["待借<br/>登记"] -->|"缺项<BR />补齐"| B{验收<br>完毕}; C["<b>文字</b>"]');
    expect(graph.nodes.map(node => node.text)).toEqual(['待借\n登记', '验收\n完毕', '<b>文字</b>']);
    expect(graph.edges[0].text).toBe('缺项\n补齐');
    const doc = createDefaultDocument();
    doc.elements = layoutFlowchart(graph, { x: 0, y: 0 });
    const canvas = doc.elements.map(element => renderToStaticMarkup(reactElement(ElementRenderer,
      { element, elements: doc.elements, markerPrefix: 'test', zoom: 1, background: '#FFFFFF' }))).join('');
    const svg = generateCleanSvg(doc, [], { scope: 'all', background: 'transparent', padding: 0 });
    for (const output of [canvas, svg]) {
      expect(output).not.toMatch(/&lt;br/i);
      for (const word of ['待借', '登记', '验收', '完毕', '缺项', '补齐']) {
        expect(output).toMatch(new RegExp('<tspan[^>]*>' + word + '</tspan>'));
      }
    }
  });
  it('保留串联连线与边标签', () => {
    expect(parseFlowchart('flowchart LR\nA -->|是| B --> C').edges).toEqual([
      { from: 'A', to: 'B', text: '是' }, { from: 'B', to: 'C' },
    ]);
  });
  it('后续声明可补充已引用节点的标签', () => {
    expect(parseFlowchart('flowchart TD\nA --> B; B[(数据)]').nodes).toHaveLength(2);
    expect(parseFlowchart('flowchart TD\nA --> B; B[(数据)]').nodes[1].text).toBe('数据');
  });
  it('接受注释、Windows 换行、中文和连字符标识', () => {
    const graph = parseFlowchart('%% note\r\nflowchart LR\r\n入口 --> api-gateway %% 结束');
    expect(graph.edges[0]).toEqual({ from: '入口', to: 'api-gateway' });
  });
  it.each([
    ['graph LR\nA', 1], ['flowchart TD\nA[缺失', 2], ['flowchart LR\nA -->\nB', 2],
    ['flowchart TD\nA\nB -.-> C', 3], ['flowchart LR\nA -->|未结束 B', 2],
  ])('按源文件行号报错', (source, line) => {
    expect(() => parseFlowchart(source)).toThrow(`第 ${line} 行`);
  });
});

describe('绘图元素布局', () => {
  it.each(['TD', 'LR'])('在 %s 布局中给长中文判断折行，并为实际高度留出通道', direction => {
    const question = '借用资料与操作培训记录是否齐全？';
    const description = '复核设备归还状态并填写检查情况之后由实验室管理员确认并归档。';
    const graph = parseFlowchart(`flowchart ${direction}\nA{${question}} --> B[${description}]`);
    const nodes = layoutFlowchart(graph, { x: 0, y: 0 }).filter(isConnectableShape);
    for (const node of nodes) {
      const layout = layoutElementText(node);
      expect(layout.lines.length).toBeGreaterThan(1);
      expect(layout.lines.join('')).toBe(node.label?.text);
      expect(layout.overflow).toBe(false);
      expect(node.width).toBeLessThanOrEqual(280);
    }
    const [a, b] = nodes;
    expect(direction === 'TD' ? b.y - (a.y + a.height) : b.x - (a.x + a.width)).toBe(96);
  });
  it.each(['TD', 'LR'])('按 %s 布置分支、汇合、回边和孤立节点', direction => {
    const elements = layoutFlowchart(parseFlowchart(`flowchart ${direction}
      A[入口] --> B{检查} -->|通过| D[(数据)]
      A --> C(人工复核) --> D
      D --> A
      E[独立记录]`), { x: 90, y: 120 });
    const nodes = elements.filter(isConnectableShape);
    expect(nodes).toHaveLength(5);
    for (const [i, node] of nodes.entries()) {
      for (const other of nodes.slice(i + 1)) {
        expect(node.x + node.width <= other.x || other.x + other.width <= node.x
          || node.y + node.height <= other.y || other.y + other.height <= node.y).toBe(true);
      }
    }
    const links = elements.filter((el): el is ConnectorElement => el.type === 'arrow');
    const labelled = links.find(el => el.label?.text === '通过')!;
    expect(labelled.startBinding?.elementId).toBe(nodes[1].id);
    expect(nodes.some(el => el.id === labelled.endBinding?.elementId && el.type === 'cylinder')).toBe(true);
    expect(labelled.startBinding?.side).toBe(direction === 'LR' ? 'right' : 'bottom');
  });
});

it('导入追加到原图下方，一步撤销和重做，语法错误保留原图与历史', () => {
  const store = useEditorStore.getState;
  store().newDocument();
  const source = 'flowchart TD\nA --> B';
  const first = store().importFlowchart(source);
  const before = store().document;
  const history = store().history;
  expect(() => store().importFlowchart('flowchart TD\nA -->')).toThrow('第 2 行');
  expect(store().document).toBe(before);
  expect(store().history).toBe(history);
  const added = store().importFlowchart(source);
  const previousBounds = getUnionBounds(first)!;
  expect(getUnionBounds(added)!.y).toBeGreaterThan(previousBounds.y + previousBounds.height);
  expect(new Set(store().document.elements.map(el => el.id)).size).toBe(6);
  store().undo();
  expect(store().document.elements).toEqual(before.elements);
  store().redo();
  expect(store().document.elements).toHaveLength(6);
});
