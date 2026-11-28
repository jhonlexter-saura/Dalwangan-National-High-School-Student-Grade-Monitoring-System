import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from "lucide-react";

const ToastContext = createContext(null);

/* ── variant config ─────────────────────────────────────── */
const VARIANTS = {
  success: {
    icon: CheckCircle2,
    className: "border-green-200 bg-green-50 text-green-700",
    barColor: "bg-green-500",
    duration: 3000,
    role: "status",
    ariaLive: "polite",
  },
  error: {
    icon: XCircle,
    className: "border-red-300 bg-red-50 text-red-800",
    barColor: "bg-red-500",
    duration: 8000,
    role: "alert",
    ariaLive: "assertive",
  },
  warning: {
    icon: TriangleAlert,
    className: "border-amber-300 bg-amber-50 text-amber-800",
    barColor: "bg-amber-500",
    duration: 6000,
    role: "alert",
    ariaLive: "assertive",
  },
  info: {
    icon: Info,
    className: "border-blue-200 bg-blue-50 text-blue-700",
    barColor: "bg-blue-500",
    duration: 4000,
    role: "status",
    ariaLive: "polite",
  },
};

/* ── single toast ────────────────────────────────────────── */
function Toast({ toast, onRemove }) {
  const variant = VARIANTS[toast.type] || VARIANTS.info;
  const Icon = variant.icon;
  const duration = toast.duration ?? variant.duration;

  const [paused, setPaused] = useState(false);
  const [exiting, setExiting] = useState(false);
  const remainingRef = useRef(duration);
  const startRef = useRef(0);

  /* Run / pause / resume countdown cleanly without stale closures */
  useEffect(() => {
    if (exiting || paused) return undefined;

    startRef.current = Date.now();
    const timer = window.setTimeout(() => {
      setExiting(true);
    }, remainingRef.current);

    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(
        0,
        remainingRef.current - (Date.now() - startRef.current)
      );
    };
  }, [paused, exiting]);

  /* Fallback cleanup in case CSS animations are disabled (e.g., reduced motion) */
  useEffect(() => {
    if (!exiting) return undefined;
    const fallback = window.setTimeout(() => onRemove(toast.id), 450);
    return () => window.clearTimeout(fallback);
  }, [exiting, onRemove, toast.id]);

  const handleAnimationEnd = (e) => {
    if (e.animationName === "toast-exit") {
      onRemove(toast.id);
    }
  };

  const handleDismiss = () => {
    setExiting(true);
  };

  return (
    <div
      className={`toast-enter pointer-events-auto flex flex-col overflow-hidden rounded-xl border shadow-lg backdrop-blur-sm ${variant.className} ${exiting ? "toast-exit" : ""}`}
      role={variant.role}
      aria-live={variant.ariaLive}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onAnimationEnd={handleAnimationEnd}
    >
      {/* Content row */}
      <div className="flex items-start gap-3 px-4 py-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" />

        <p className="flex-1 text-sm font-medium leading-5">
          {toast.message}
        </p>

        <button
          type="button"
          onClick={handleDismiss}
          className="rounded-md p-0.5 opacity-70 hover:bg-black/5 hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Progress bar */}
      <div className="h-1 w-full bg-black/5">
        <div
          className={`h-full ${variant.barColor}`}
          style={{
            animation: `toast-progress ${duration}ms linear forwards`,
            animationPlayState: paused || exiting ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
}

/* ── provider ────────────────────────────────────────────── */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);

  const removeToast = useCallback((id) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = "info", duration) => {
    const id = ++nextId.current;

    setToasts((current) => [
      ...current.slice(-3),
      { id, message, type, duration },
    ]);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, removeToast }}>
      {children}

      <div className="pointer-events-none fixed right-4 top-[5.25rem] z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onRemove={removeToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error("useToast must be used inside ToastProvider");
  }

  return context;
}
