'use client';

import { useId } from 'react';

const inputCls = 'w-full rounded border px-3 py-2';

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
      {hint && !error && <p className="text-xs opacity-70">{hint}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">
      {message}
    </p>
  );
}

export const buttonCls =
  'rounded bg-green-700 px-4 py-2 font-medium text-white disabled:opacity-60';
export const linkCls = 'text-green-800 underline';
