'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';

/**
 * Send a workout to Instinct by hand: copy the summary (or open a new iMessage with it), paste it
 * into the Instinct chat, then paste Instinct's reply back with "Paste Instinct's reply".
 */
export function SummaryActions({ text, sessionId }: { text: string; sessionId: string }) {
  const [copied, setCopied] = useState<'ok' | 'select' | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('ok');
    } catch {
      // No clipboard access (e.g. plain http on the home network): select the text instead.
      const el = box.current;
      if (el) {
        el.focus();
        el.setSelectionRange(0, el.value.length);
        setCopied(document.execCommand('copy') ? 'ok' : 'select');
      }
    }
  }

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, border: '1px solid #3a3360' }}>
      <strong>Send to Instinct</strong>
      <textarea ref={box} readOnly value={text} dir="auto" rows={Math.min(10, text.split('\n').length + 1)}
        aria-label="Workout summary"
        style={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--raised)', color: 'var(--text)', padding: 12, fontSize: 14, fontFamily: 'inherit', resize: 'none' }} />
      <button className="btn-primary" onClick={copy}>{copied === 'ok' ? '✓ Copied' : 'Copy summary'}</button>
      {copied === 'select' && <span className="muted" style={{ fontSize: 14 }}>The text is selected: tap Copy on the menu.</span>}
      <a href={`sms:&body=${encodeURIComponent(text)}`}
        style={{ minHeight: 48, borderRadius: 14, border: '1px solid var(--border)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', fontWeight: 600 }}>
        Open in Messages
      </a>
      <span className="muted" style={{ fontSize: 13 }}>Opens a new message with the summary; pick your Instinct chat.</span>
      <Link href={`/coach/new?session=${sessionId}`} style={{ color: 'var(--coach)', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>
        Paste Instinct&apos;s reply
      </Link>
    </div>
  );
}
