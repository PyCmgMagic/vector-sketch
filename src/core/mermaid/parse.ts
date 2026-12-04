export interface FlowNode {
  id: string;
  text: string;
  shape: 'rectangle' | 'rounded' | 'decision' | 'database';
}

export interface Flowchart {
  direction: 'TD' | 'LR';
  nodes: FlowNode[];
  edges: { from: string; to: string; text?: string }[];
}

const shapes = [
  { open: '[(', close: ')]', shape: 'database' },
  { open: '[', close: ']', shape: 'rectangle' },
  { open: '(', close: ')', shape: 'rounded' },
  { open: '{', close: '}', shape: 'decision' },
] as const;

export function parseFlowchart(source: string): Flowchart {
  const nodes = new Map<string, FlowNode>();
  const edges: Flowchart['edges'] = [];
  let direction: Flowchart['direction'] | undefined;
  const lines = source.replace(/^\uFEFF/, '').split(/\r\n?|\n/);

  for (const [index, line] of lines.entries()) {
    let rest = line.trim();
    const fail = (message: string): never => { throw new Error(`第 ${index + 1} 行：${message}`); };
    function take(token: string) {
      if (!rest.startsWith(token)) return false;
      rest = rest.slice(token.length).trimStart();
      return true;
    }
    function label(close: string): string {
      const quoted = rest.startsWith('"');
      if (quoted) rest = rest.slice(1);
      const stop = rest.indexOf(quoted ? '"' : close);
      if (stop === -1) return fail(`标签缺少结束符 ${quoted ? '"' : close}`);
      const text = rest.slice(0, stop).trim();
      rest = rest.slice(stop + (quoted ? 1 : close.length)).trimStart();
      if (quoted && !take(close)) return fail(`标签后需要 ${close}`);
      // Mermaid labels allow explicit line breaks. Keep other markup as plain text.
      return text.replace(/<br\s*\/?\s*>/gi, '\n');
    }
    function node(): string {
      const id = /^[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/u.exec(rest)?.[0];
      if (!id) return fail('需要节点标识，例如 A[开始]');
      take(id);
      const bracket = shapes.find(({ open }) => rest.startsWith(open));
      if (bracket) {
        take(bracket.open);
        nodes.set(id, { id, text: label(bracket.close), shape: bracket.shape });
      } else if (!nodes.has(id)) {
        nodes.set(id, { id, text: id, shape: 'rectangle' });
      }
      return id;
    }
    while (rest && !rest.startsWith('%%')) {
      if (!direction) {
        const header = /^flowchart\s+(TD|LR)(?=\s|;|$)/.exec(rest);
        if (!header) return fail('首行应为 flowchart TD 或 flowchart LR');
        direction = header[1] as Flowchart['direction'];
        take(header[0]);
      } else {
        let from = node();
        while (take('-->')) {
          const text = take('|') ? label('|') : undefined;
          const to = node();
          edges.push({ from, to, ...(text && { text }) });
          from = to;
        }
      }
      if (rest && !rest.startsWith('%%') && !take(';')) {
        fail('需要换行、分号或 --> 连线');
      }
    }
  }
  if (!direction) throw new Error('第 1 行：首行应为 flowchart TD 或 flowchart LR');
  if (!nodes.size) throw new Error('第 1 行：流程图至少需要一个节点');
  return { direction, nodes: [...nodes.values()], edges };
}
