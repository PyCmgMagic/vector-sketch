import { deserializeDocument, serializeDocument, triggerFileDownload } from '../../core/io/serializer';
import { useEditorStore } from '../../store/useEditorStore';

export async function readDocument(file: File, onLoaded: () => void) {
  const { loadDocument, pushToast } = useEditorStore.getState();
  try {
    const result = deserializeDocument(await file.text());
    if (!result.ok) {
      pushToast('error', result.error);
      return;
    }
    loadDocument(result.data);
    onLoaded();
  } catch {
    pushToast('error', `无法读取「${file.name}」`);
  }
}

export function saveLocalDocument(): void {
  const { document: doc, pushToast } = useEditorStore.getState();
  const filename = `${doc.name}.vdraft.json`;
  try {
    triggerFileDownload(serializeDocument(doc), filename, 'application/json;charset=utf-8');
    pushToast('success', `已开始下载「${filename}」`);
  } catch {
    pushToast('error', '无法下载文档，请重试');
  }
}
