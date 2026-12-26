'use client';

import { useId } from 'react';

const inputCls =
  'min-h-14 w-full rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 text-lg';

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
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-semibold">
        {label}
      </label>
      <input
        id={id}
        className={inputCls}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        {...props}
      />
      {hint && !error && <p className="text-sm text-tinta-2">{hint}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-base font-medium text-peligro">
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
      className="rounded border border-peligro bg-peligro-suave p-2 text-base font-medium text-peligro"
    >
      {message}
    </p>
  );
}

export const buttonCls =
  'inline-flex min-h-14 w-full items-center justify-center rounded bg-cultivo px-5 py-3 text-lg font-semibold text-white hover:bg-cultivo-oscuro disabled:opacity-60';
export const linkCls = 'inline-flex min-h-11 items-center text-cultivo font-semibold underline';
export const selectCls = `${inputCls} appearance-auto`;
