import { screenToWorld } from '../../core/geometry/bounds';
import { createElement } from '../../core/model/factory';
import { imageSourceError, isImageMimeType, MAX_IMAGE_BYTES } from '../../core/model/imageSource';
import type { CanvasElement, Point } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

type CanvasSize = { width: number; height: number };

function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function transferredFiles(data: DataTransfer): File[] {
  if (data.files.length) return Array.from(data.files);
  return Array.from(data.items).flatMap(item => {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}

export async function insertImageFiles(files: File[], size: CanvasSize, screenPoint?: Point) {
  const { documentSession, viewport } = useEditorStore.getState();
  const center = screenToWorld(screenPoint ?? { x: size.width / 2, y: size.height / 2 }, viewport);
  const images: CanvasElement[] = [];
  for (const file of files) {
    const state = useEditorStore.getState();
    if (state.documentSession !== documentSession) return;
    const name = file.name || '图片';
    if (!isImageMimeType(file.type)) {
      state.pushToast('error', `「${name}」不是图片文件`);
      continue;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      state.pushToast('error', `「${name}」超过 5 MiB，请压缩后再插入`);
      continue;
    }
    try {
      const src = await readImageFile(file);
      const sourceError = imageSourceError(src);
      if (sourceError) {
        if (useEditorStore.getState().documentSession === documentSession) {
          state.pushToast('error', `「${name}」：${sourceError}`);
        }
        continue;
      }
      const image = new Image();
      image.src = src;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Invalid image dimensions');
      const scale = Math.min(1, size.width / viewport.zoom / image.naturalWidth,
        size.height / viewport.zoom / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      const offset = images.length * 16 / viewport.zoom;
      const current = useEditorStore.getState();
      if (current.documentSession !== documentSession) return;
      images.push(createElement('image', {
        src, name, width, height, x: center.x - width / 2 + offset, y: center.y - height / 2 + offset,
        originalWidth: image.naturalWidth, originalHeight: image.naturalHeight, aspectLocked: true,
      }));
    } catch {
      if (useEditorStore.getState().documentSession === documentSession) {
        state.pushToast('error', `无法读取「${name}」，请换用 PNG、JPEG 等常见格式`);
      }
    }
  }
  const current = useEditorStore.getState();
  if (!images.length || current.documentSession !== documentSession) return;
  current.setActiveTool('select');
  current.setContextMenu(null);
  current.addElements(images);
}
