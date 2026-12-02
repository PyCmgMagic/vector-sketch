import { deserializeDocument, serializeDocument, triggerFileDownload } from '../../core/io/serializer';
import { useEditorStore } from '../../store/useEditorStore';

async function readDocument(file: File) {
  const { loadDocument, pushToast } = useEditorStore.getState();
  try {
    const result = deserializeDocument(await file.text());
    if (!result.ok) {
      pushToast('error', result.error);
      return;
    }
    loadDocument(result.data, { silent: true });
    pushToast('success', `已打开「${result.data.name}」`);
  } catch {
    pushToast('error', `无法读取「${file.name}」`);
  }
}

export function openLocalDocument(): void {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.vdraft.json';
  picker.hidden = true;
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    picker.remove();
    if (file) void readDocument(file);
  }, { once: true });
  picker.addEventListener('cancel', () => picker.remove(), { once: true });
  document.body.appendChild(picker);
  try {
    picker.click();
  } catch {
    picker.remove();
    useEditorStore.getState().pushToast('error', '无法打开文件选择器');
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
