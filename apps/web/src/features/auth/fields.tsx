'use client';

import { useId } from 'react';

const inputCls =
  'min-h-12 w-full rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2 text-base';

export function TextField({
  label,
  error,
  hint,
  ...props
}: {
  label: string;
  error?: string | null;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        className={inputCls}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        {...props}
      />
      {hint && !error && <p className="text-xs text-tinta-2">{hint}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded border border-peligro bg-peligro-suave p-2 text-sm text-peligro"
    >
      {message}
    </p>
  );
}

export const buttonCls =
  'inline-flex min-h-14 items-center justify-center rounded bg-cultivo px-5 py-2 font-semibold text-white hover:bg-cultivo-oscuro disabled:opacity-60';
export const linkCls = 'text-cultivo underline';
