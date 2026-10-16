'use client'
import { useState } from 'react';
import type { CodeStep } from '@/lib/api';
import { LibBadge } from './fields';

/**
 * Splits Python source into plain text, strings and comments, so they
 * can be colored. A # inside a string (like "#5b8def") isn't a comment.
 */
function tokenize(code: string): { text: string; kind: 'plain' | 'string' | 'comment' }[] {
  const tokens: { text: string; kind: 'plain' | 'string' | 'comment' }[] = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) tokens.push({ text: plain, kind: 'plain' });
    plain = '';
  };
  while (i < code.length) {
    const ch = code[i];
    if (ch === '#') {
      flush();
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? code.length : end;
      tokens.push({ text: code.slice(i, stop), kind: 'comment' });
      i = stop;
    } else if (ch === '"' || ch === "'") {
      flush();
      let j = i + 1;
      while (j < code.length && code[j] !== ch && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1;
      tokens.push({ text: code.slice(i, j + 1), kind: 'string' });
      i = j + 1;
    } else {
      plain += ch;
      i += 1;
    }
  }
  flush();
  return tokens;
}

function CodeBlock({ code }: { code: string }) {
  return (
    // Paper can't scroll sideways, so long lines wrap when printed
    <pre className="p-3 overflow-x-auto print:overflow-visible print:whitespace-pre-wrap print:break-words font-mono text-xs leading-5 bg-surface-muted border border-border rounded-md">
      <code>
        {tokenize(code).map((t, i) =>
          t.kind === 'plain' ? (
            t.text
          ) : (
            <span key={i} className={t.kind === 'comment' ? 'text-muted-foreground italic' : 'text-primary-strong'}>
              {t.text}
            </span>
          ),
        )}
      </code>
    </pre>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="px-2.5 py-1 text-xs font-medium border border-border rounded-md hover:bg-surface-muted print:hidden"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

export function CodeSteps({ steps }: { steps: CodeStep[] }) {
  const script = [...steps.map((s) => s.code), 'fig.show()'].join('\n\n');

  return (
    <section id="code-steps" aria-labelledby="code-steps-title" className="scroll-mt-6 p-4 bg-surface border border-border rounded-lg shadow-card print:p-0 print:border-0 print:shadow-none print:mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="code-steps-title" className="text-lg font-semibold">
          How this chart is made
        </h2>
        <CopyButton text={script} label="Copy full script" />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        This is the code the app ran for your current settings, in order. Each step shows which
        control it came from. <LibBadge lib="pandas" /> steps reshape the data;{' '}
        <LibBadge lib="plotly" /> steps draw it. Paste the full script into a Jupyter notebook
        next to your CSV to get the same chart.
      </p>

      <ol className="mt-4 space-y-4">
        {steps.map((step, i) => (
          <li key={i} className="break-inside-avoid">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center justify-center size-5 font-mono text-[11px] text-muted-foreground border border-border rounded-full">
                {i + 1}
              </span>
              <LibBadge lib={step.lib} />
              <span className="text-sm font-semibold">{step.setting}</span>
              <a
                href={step.docs}
                target="_blank"
                rel="noreferrer"
                className="ml-auto text-xs font-medium text-primary-strong hover:underline print:hidden"
              >
                Docs ↗
              </a>
            </div>
            <p className="mt-1 mb-2 text-sm text-muted-foreground">{step.summary}</p>
            <CodeBlock code={step.code} />
          </li>
        ))}
      </ol>

      <details className="mt-5 group print:hidden">
        <summary className="flex items-center justify-between cursor-pointer list-none text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <span>Full script</span>
          <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-90">
            ›
          </span>
        </summary>
        <div className="mt-3 space-y-2">
          <div className="flex justify-end">
            <CopyButton text={script} label="Copy" />
          </div>
          <CodeBlock code={script} />
        </div>
      </details>
    </section>
  );
}
