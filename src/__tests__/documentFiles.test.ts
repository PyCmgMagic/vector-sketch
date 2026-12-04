import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readDocument } from '../components/Toolbar/documentFiles';
import { serializeDocument } from '../core/io/serializer';
import { createDefaultDocument } from '../core/model/factory';
import { useEditorStore } from '../store/useEditorStore';

function delayedFile() {
  let resolve!: (text: string) => void;
  let reject!: (reason: Error) => void;
  const pending = new Promise<string>((succeed, fail) => {
    resolve = succeed;
    reject = fail;
  });
  const file = new File([], '待加载.vdraft.json');
  vi.spyOn(file, 'text').mockReturnValue(pending);
  return { file, resolve, reject };
}

describe('异步打开项目文件', () => {
  beforeEach(() => {
    useEditorStore.getState().newDocument();
    useEditorStore.setState({ toasts: [] });
  });

  it('后选择的有效项目优先，先前的读取结果不会覆盖它', async () => {
    const earlier = delayedFile();
    const staleCallback = vi.fn();
    const earlierRead = readDocument(earlier.file, staleCallback);
    const latest = createDefaultDocument('最近选择');
    const onLoaded = vi.fn();
    await readDocument(new File([serializeDocument(latest)], '最近选择.vdraft.json'), onLoaded);
    const loaded = useEditorStore.getState().document;
    earlier.resolve(serializeDocument(createDefaultDocument('过期项目')));
    await earlierRead;
    expect(loaded.name).toBe(latest.name);
    expect(useEditorStore.getState().document).toBe(loaded);
    expect(onLoaded).toHaveBeenCalledOnce();
    expect(staleCallback).not.toHaveBeenCalled();
  });

  it('切换画布后，过期的读取失败不会提示当前文档', async () => {
    const earlier = delayedFile();
    const onLoaded = vi.fn();
    const earlierRead = readDocument(earlier.file, onLoaded);
    useEditorStore.getState().newDocument();
    const current = useEditorStore.getState().document;
    earlier.reject(new Error('读取失败'));
    await earlierRead;
    expect(useEditorStore.getState().document).toBe(current);
    expect(useEditorStore.getState().toasts).toEqual([]);
    expect(onLoaded).not.toHaveBeenCalled();
  });
});
