import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ToastMessage } from '../../core/model/types';
import { useEditorStore } from '../../store/useEditorStore';

const appearances = {
  info: {
    icon: Info, label: '提示',
    light: 'border-blue-200 bg-blue-50 text-blue-900',
    dark: 'border-blue-800 bg-blue-950 text-blue-100',
  },
  success: {
    icon: CircleCheck, label: '成功',
    light: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    dark: 'border-emerald-800 bg-emerald-950 text-emerald-100',
  },
  error: {
    icon: CircleAlert, label: '错误',
    light: 'border-rose-200 bg-rose-50 text-rose-900',
    dark: 'border-rose-800 bg-rose-950 text-rose-100',
  },
} as const;

function ToastItem({ toast, theme }: { toast: ToastMessage; theme: 'light' | 'dark' }) {
  const dismissToast = useEditorStore(state => state.dismissToast);
  const { id, type, message } = toast;
  useEffect(() => {
    const timer = window.setTimeout(() => dismissToast(id), 3500);
    return () => window.clearTimeout(timer);
  }, [dismissToast, id]);

  const appearance = appearances[type];
  const Icon = appearance.icon;
  return (
    <li className={`flex items-start gap-2.5 rounded-xl border py-2 ps-3 pe-1.5 shadow-md ${appearance[theme]}`}>
      <Icon size={18} aria-hidden="true" className="mt-1.5 shrink-0" />
      <p role={type === 'error' ? 'alert' : 'status'} className="min-w-0 flex-1 py-1 text-sm leading-5 wrap-anywhere">
        <span className="sr-only">{appearance.label}，</span>{message}
      </p>
      <button
        type="button"
        aria-label={`关闭通知：${message}`}
        onClick={() => dismissToast(id)}
        className="pointer-events-auto grid size-8 shrink-0 place-items-center rounded-md opacity-75 hover:bg-current/10 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-current"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </li>
  );
}

export function ToastContainer() {
  const toasts = useEditorStore(state => state.toasts);
  const theme = useEditorStore(state => state.document.canvas.theme);
  if (!toasts.length) return null;

  return createPortal(
    <ul
      aria-label="通知"
      data-theme={theme}
      className="pointer-events-none fixed inset-x-0 bottom-20 z-50 mx-auto flex max-h-[calc(100dvh-10rem)] w-max max-w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 overflow-y-auto max-md:bottom-40"
    >
      {toasts.map(toast => <ToastItem key={toast.id} toast={toast} theme={theme} />)}
    </ul>,
    document.body,
  );
}
