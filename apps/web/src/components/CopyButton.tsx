import { useRef, useState } from 'react';

interface CopyButtonProps {
  text: string;
  label?: string;
  ariaLabel: string;
  className?: string;
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export default function CopyButton({
  text,
  label,
  ariaLabel,
  className = '',
}: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const lastMsgRef = useRef('');
  const timerRef = useRef<number | undefined>(undefined);

  const handleCopy = async () => {
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopy(text);
    }

    window.clearTimeout(timerRef.current);
    setState(ok ? 'copied' : 'failed');

    // VoiceOver repeat-announcement fix: append non-breaking space if identical
    let nextMsg = ok ? 'Copied' : 'Copy failed';
    if (nextMsg === lastMsgRef.current) {
      nextMsg += '\u00A0';
    }
    lastMsgRef.current = nextMsg;
    setStatusMessage(nextMsg);

    timerRef.current = window.setTimeout(() => {
      setState('idle');
      setStatusMessage('');
    }, 2000);
  };

  return (
    <span className="relative inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={label ? undefined : ariaLabel}
        data-copied={state === 'copied' ? '' : undefined}
        data-failed={state === 'failed' ? '' : undefined}
        className={`inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${className}`}
        style={{
          borderColor: state === 'copied' ? 'var(--accent)' : 'var(--border)',
          backgroundColor:
            state === 'copied'
              ? 'color-mix(in srgb, var(--accent) 16%, transparent)'
              : 'var(--elevated)',
          color: state === 'copied' ? 'var(--accent)' : 'var(--fg)',
        }}
      >
        <span aria-hidden="true">{state === 'copied' ? '✓' : state === 'failed' ? '!' : '⧉'}</span>
        {label && <span>{state === 'copied' ? 'Copied' : label}</span>}
      </button>
      <span
        role="status"
        className="pointer-events-none text-xs font-medium transition-opacity"
        style={{
          opacity: statusMessage ? 1 : 0,
          color: state === 'failed' ? 'var(--danger)' : 'var(--accent)',
        }}
      >
        {statusMessage}
      </span>
    </span>
  );
}
