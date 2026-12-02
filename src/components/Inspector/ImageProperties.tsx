import { useState } from 'react';
import { restoreImageAspect, setImageAspectLocked } from '../../core/geometry/imageAspect';
import type { ImageElement } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';
import { button, Section } from './Fields';

export function ImageProperties({ element }: { element: ImageElement }) {
  const [restoring, setRestoring] = useState(false);
  async function restore() {
    const { documentSession } = useEditorStore.getState();
    setRestoring(true);
    try {
      let originalWidth = element.originalWidth;
      let originalHeight = element.originalHeight;
      // Older files lack intrinsic dimensions. Decode only on explicit restore,
      // then save metadata and the restored size together in one undo operation.
      if (!originalWidth || !originalHeight) {
        const image = new Image();
        image.src = element.src;
        await image.decode();
        originalWidth = image.naturalWidth;
        originalHeight = image.naturalHeight;
        if (!originalWidth || !originalHeight) throw new Error('Invalid image dimensions');
      }
      const store = useEditorStore.getState();
      if (store.documentSession !== documentSession) return;
      store.updateElements([element.id], current => {
        if (current.type !== 'image' || current.src !== element.src) return current;
        const measured = current.originalWidth === originalWidth && current.originalHeight === originalHeight
          ? current : { ...current, originalWidth, originalHeight };
        return restoreImageAspect(measured);
      });
    } catch {
      const store = useEditorStore.getState();
      if (store.documentSession === documentSession) store.pushToast('error', '无法读取图片原始比例。');
    } finally {
      setRestoring(false);
    }
  }
  return <Section title="图片">
    <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 text-xs">
      <span>锁定宽高比</span>
      <input type="checkbox" checked={element.aspectLocked !== false} disabled={element.locked}
        className="size-4 accent-(--primary)"
        onChange={event => useEditorStore.getState().updateElements([element.id], current => current.type === 'image'
          ? setImageAspectLocked(current, event.target.checked) : current)} />
    </label>
    <button type="button" className={button + ' w-full'} disabled={element.locked || restoring} onClick={() => void restore()}>
      {restoring ? '正在读取图片…' : '恢复原始比例'}
    </button>
  </Section>;
}
