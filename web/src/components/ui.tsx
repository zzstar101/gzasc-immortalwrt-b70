import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, Loader2, X, Eye, EyeOff } from 'lucide-react';
import type { ToastItem } from '../types';

/* ---------- Spring Toggle Switch (Apple / UniFi tactile feel) ---------- */
export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006fff]/40 ${
        checked
          ? 'bg-emerald-500 dark:bg-emerald-500'
          : 'bg-slate-300/90 dark:bg-slate-700'
      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 560, damping: 34 }}
        className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm ${
          checked ? 'ml-auto' : 'mr-auto'
        }`}
      />
    </button>
  );
}

/* ---------- Status Badge ---------- */
const BADGE_MAP = {
  ok: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/18 dark:text-emerald-300 ring-1 ring-emerald-500/20',
  blue: 'bg-[#006fff]/10 text-[#006fff] dark:bg-blue-500/18 dark:text-blue-300 ring-1 ring-[#006fff]/20',
  warn: 'bg-amber-500/14 text-amber-700 dark:bg-amber-500/18 dark:text-amber-300 ring-1 ring-amber-500/20',
  err: 'bg-rose-500/12 text-rose-700 dark:bg-rose-500/18 dark:text-rose-300 ring-1 ring-rose-500/20',
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 ring-1 ring-slate-900/5 dark:ring-white/8',
} as const;

export function Badge({
  children,
  tone = 'neutral',
  dot,
  className = '',
}: {
  children: React.ReactNode;
  tone?: keyof typeof BADGE_MAP;
  dot?: boolean;
  className?: string;
}) {
  const dotColor =
    tone === 'ok'
      ? 'bg-emerald-500'
      : tone === 'blue'
      ? 'bg-[#006fff]'
      : tone === 'warn'
      ? 'bg-amber-500'
      : tone === 'err'
      ? 'bg-rose-500'
      : 'bg-slate-400';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${BADGE_MAP[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />}
      {children}
    </span>
  );
}

/* ---------- Action Button with inline spinner ---------- */
const BTN_VARIANTS = {
  primary:
    'bg-[#006fff] text-white hover:bg-[#005fe0] shadow-xs shadow-[#006fff]/20 active:scale-[0.985]',
  dark:
    'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 active:scale-[0.985]',
  secondary:
    'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-[#1c212c] dark:text-slate-200 dark:ring-white/10 dark:hover:bg-[#232938]',
  ghost:
    'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-slate-100',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700 active:scale-[0.985]',
  dangerSoft:
    'bg-rose-500/10 text-rose-600 hover:bg-rose-500/18 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25',
} as const;

export function Button({
  children,
  variant = 'secondary',
  size = 'md',
  loading,
  disabled,
  className = '',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BTN_VARIANTS;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  loading?: boolean;
}) {
  const sizes = {
    xs: 'px-2.5 py-1 text-xs rounded-lg gap-1',
    sm: 'px-3 py-1.5 text-[13px] rounded-xl gap-1.5',
    md: 'px-4 py-2 text-sm rounded-xl gap-2',
    lg: 'px-5 py-2.5 text-sm rounded-xl gap-2',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium whitespace-nowrap transition-all duration-150 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${BTN_VARIANTS[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

/* ---------- Card Container ---------- */
export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl bg-white p-5 ring-1 ring-slate-900/[0.06] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_4px_12px_rgba(15,23,42,0.02)] dark:bg-[#151922] dark:ring-white/[0.07] dark:shadow-none ${className}`}
    >
      {children}
    </div>
  );
}

/* ---------- Password Input ---------- */
export function PasswordInput({
  value,
  onChange,
  placeholder,
  required,
  autoFocus,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  className?: string;
}) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        autoFocus={autoFocus}
        className={`w-full rounded-xl bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 ring-1 ring-slate-200 transition focus:outline-none focus:ring-2 focus:ring-[#006fff] dark:bg-[#0f1218] dark:text-slate-100 dark:ring-white/12 ${className}`}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setShow((s) => !s)}
        aria-label={show ? '隐藏密码' : '显示密码'}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/8 dark:hover:text-slate-200 cursor-pointer"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/* ---------- Modal Dialog ---------- */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${widthClass} overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/10 shadow-2xl dark:bg-[#161a24] dark:ring-white/10`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-white/8">
              <div>
                <h3 className="text-[15.5px] font-semibold text-slate-900 dark:text-white">{title}</h3>
                {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/8 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Toast Stack ---------- */
export function ToastStack({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="pointer-events-none fixed right-4 bottom-20 z-[100] flex max-w-sm flex-col gap-2 md:bottom-5 md:right-5">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            className="pointer-events-auto flex items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 text-[13px] font-medium text-slate-800 shadow-lg ring-1 ring-slate-900/8 dark:bg-[#1c212d] dark:text-slate-100 dark:ring-white/12"
          >
            {t.tone === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
            {t.tone === 'err' && <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />}
            {t.tone === 'info' && <Info className="h-4 w-4 shrink-0 text-[#006fff]" />}
            <span>{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export const inputCls =
  'w-full rounded-xl bg-white px-3.5 py-2.5 text-sm text-slate-900 ring-1 ring-slate-200 transition focus:outline-none focus:ring-2 focus:ring-[#006fff] disabled:opacity-50 dark:bg-[#0f1218] dark:text-slate-100 dark:ring-white/12';
