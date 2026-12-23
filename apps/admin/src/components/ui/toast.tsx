'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

interface Toast {
  id: number;
  text: string;
  bad: boolean;
}
type Show = (text: string, opts?: { bad?: boolean }) => void;
const ToastContext = createContext<Show>(() => {});

/** Says what an action just did. Only call it after the API confirmed it. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback<Show>(
    (text, opts) => {
      const id = next.current++;
      setToasts((t) => [...t.slice(-2), { id, text, bad: !!opts?.bad }]);
      setTimeout(() => close(id), opts?.bad ? 9000 : 5000);
    },
    [close],
  );
  // The browser's top layer, so a toast is also visible above an open dialog.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof el.showPopover !== 'function') return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (toasts.length > 0) el.showPopover();
  }, [toasts]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" ref={box} popover="manual" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.bad ? 'toast bad' : 'toast'}>
            {t.bad ? <CircleAlert size={19} aria-hidden /> : <CircleCheck size={19} aria-hidden />}
            <p>{t.text}</p>
            <button type="button" aria-label="Dismiss" onClick={() => close(t.id)}>
              <X size={16} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
