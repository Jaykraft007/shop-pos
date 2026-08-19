import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { useEffect } from 'react';
import { X } from 'lucide-react';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/* ---------------------------------------------------------------- Button */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-jade-600 text-white hover:bg-jade-700 disabled:hover:bg-jade-600',
  secondary: 'bg-surface text-body border border-line-200 hover:border-line-300 hover:bg-line-100/60',
  ghost: 'text-muted-600 hover:bg-line-100 hover:text-body',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:hover:bg-red-600',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-[15px] gap-2',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({ variant = 'primary', size = 'md', className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center rounded-md font-semibold transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-45',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
    />
  );
}

/* ----------------------------------------------------------------- Field */

const controlBase =
  'w-full rounded-md border border-line-200 bg-surface px-3 text-sm text-body placeholder:text-muted-400 ' +
  'transition-colors hover:border-line-300 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15 ' +
  'disabled:bg-line-100 disabled:text-muted-500';

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">
      {children}
    </label>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  adornment?: ReactNode;
}

export function Field({ label, hint, adornment, className, id, ...props }: FieldProps) {
  return (
    <div className={className}>
      {label && <Label htmlFor={id}>{label}</Label>}
      <div className="relative">
        <input id={id} {...props} className={cx(controlBase, 'h-10', adornment ? 'pr-10' : '')} />
        {adornment && <div className="absolute inset-y-0 right-0 flex items-center pr-1.5">{adornment}</div>}
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted-500">{hint}</p>}
    </div>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function SelectField({ label, className, children, id, ...props }: SelectFieldProps) {
  return (
    <div className={className}>
      {label && <Label htmlFor={id}>{label}</Label>}
      <select id={id} {...props} className={cx(controlBase, 'h-10 cursor-pointer appearance-none pr-8')}>
        {children}
      </select>
    </div>
  );
}

/* ------------------------------------------------------------------ Card */

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-card border border-line-200 bg-surface shadow-raise', className)}>{children}</div>
  );
}

export function CardHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line-100 px-5 py-3.5">
      <h2 className="text-sm font-bold text-body">{title}</h2>
      {action}
    </div>
  );
}

/* ----------------------------------------------------------------- Badge */

type Tone = 'jade' | 'amber' | 'red' | 'neutral';

const badgeTones: Record<Tone, string> = {
  jade: 'bg-jade-50 text-jade-700 ring-jade-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  red: 'bg-red-50 text-red-700 ring-red-100',
  neutral: 'bg-line-100 text-muted-600 ring-line-200',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.04em] ring-1 ring-inset',
        badgeTones[tone],
      )}
    >
      {children}
    </span>
  );
}

/* ----------------------------------------------------------------- Modal */

export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  width = 'max-w-lg',
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/45 p-4 backdrop-blur-[2px]">
      {/* Capped to the viewport and laid out as a column, so a long form
          scrolls inside itself. Centring an over-tall dialog on a scrolling
          overlay instead would push its top above the scroll origin, putting
          that part permanently out of reach. dvh so a phone's address bar
          sliding away doesn't leave the footer hanging off the bottom. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-xl border border-line-200 bg-surface shadow-lift',
          width,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-body">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted-500">{description}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 rounded-md p-1.5 text-muted-400 transition-colors hover:bg-line-100 hover:text-body"
          >
            <X size={18} />
          </button>
        </div>

        {/* min-h-0 is what actually lets this shrink inside the flex column —
            without it the body keeps its full height and overflows anyway. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {/* Stays put at the bottom: the primary action must never be the thing
            you have to scroll to find. */}
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-line-100 px-6 py-4">{footer}</div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Feedback */

export function Alert({ tone = 'red', children }: { tone?: Tone; children: ReactNode }) {
  const tones: Record<Tone, string> = {
    red: 'bg-red-50 text-red-700 border-red-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    jade: 'bg-jade-50 text-jade-700 border-jade-100',
    neutral: 'bg-line-100 text-muted-600 border-line-200',
  };
  return <div className={cx('rounded-md border px-3 py-2 text-sm font-medium', tones[tone])}>{children}</div>;
}

export function EmptyState({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-line-100 text-muted-400">
        {icon}
      </div>
      <p className="text-sm font-semibold text-body">{title}</p>
      {hint && <p className="mt-1 max-w-xs text-sm text-muted-500">{hint}</p>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-md bg-line-100', className)} />;
}

/* ----------------------------------------------------------------- Table */

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th
      className={cx(
        'whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500',
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cx('px-4 py-3 text-sm text-body', className)}>{children}</td>;
}

export function TableFrame({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-line-200 bg-surface shadow-raise">
      <table className="w-full min-w-[640px]">{children}</table>
    </div>
  );
}

export function Thead({ children }: { children: ReactNode }) {
  return <thead className="border-b border-line-100 bg-paper/60">{children}</thead>;
}
