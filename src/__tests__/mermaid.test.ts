import { describe, expect, it } from 'vitest';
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
