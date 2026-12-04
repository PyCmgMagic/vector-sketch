import { filenameForDownload } from '../../core/io/filename';
import { deserializeDocument, serializeDocument, triggerFileDownload } from '../../core/io/serializer';
import { useEditorStore } from '../../store/useEditorStore';

let latestRead = 0;

export async function readDocument(file: File, onLoaded: () => void) {
  const request = ++latestRead;
  const { loadDocument, pushToast, documentSession } = useEditorStore.getState();
  const isCurrent = () => request === latestRead && documentSession === useEditorStore.getState().documentSession;
  try {
    const text = await file.text();
    if (!isCurrent()) return;
    const result = deserializeDocument(text);
    if (!result.ok) {
      pushToast('error', result.error);
      return;
    }
    loadDocument(result.data);
    onLoaded();
  } catch {
    if (isCurrent()) pushToast('error', `无法读取「${file.name}」`);
  }
}

export function saveLocalDocument(): void {
  const { document: doc, pushToast } = useEditorStore.getState();
  const filename = `${filenameForDownload(doc.name)}.vdraft.json`;
  try {
    triggerFileDownload(serializeDocument(doc), filename, 'application/json;charset=utf-8');
    pushToast('success', `已开始下载「${filename}」`);
  } catch {
    pushToast('error', '无法下载文档，请重试');
  }
}
