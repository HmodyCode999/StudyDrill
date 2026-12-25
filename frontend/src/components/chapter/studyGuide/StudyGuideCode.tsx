import { Fragment, useMemo, useState } from 'react';
import { IconCheck, IconCopy } from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import {
  parseMermaidFlowchart,
  type MermaidFlowchart,
  type MermaidNode,
} from '@/engine/studyGuide';
import { cn } from '@/engine/theme';

const CODE_TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|from|import|export|def|yield|class|interface|type|throw|new|try|catch|async|await|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|CREATE|TABLE|AND|OR|NOT|IN|AS|JOIN|true|false|null|None|undefined|True|False)\b|\b\d+(?:\.\d+)?\b)/g;

const KEYWORD_SET = new Set([
  'const',
  'let',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'from',
  'import',
  'export',
  'def',
  'yield',
  'class',
  'interface',
  'type',
  'throw',
  'new',
  'try',
  'catch',
  'async',
  'await',
  'SELECT',
  'FROM',
  'WHERE',
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'TABLE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'AS',
  'JOIN',
  'true',
  'false',
  'null',
  'None',
  'undefined',
  'True',
  'False',
]);

function HighlightedCodeLine({ line, language }: { line: string; language: string }) {
  const lang = language.toLowerCase();
  if (lang === 'text' || lang === 'plain' || lang === 'ascii') {
    return <>{line}</>;
  }

  const parts: Array<{ text: string; cls?: string }> = [];
  let lastIdx = 0;
  CODE_TOKEN_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = CODE_TOKEN_RE.exec(line)) !== null) {
    const tok = m[0];
    if (m.index > lastIdx) {
      parts.push({ text: line.slice(lastIdx, m.index) });
    }
    if (tok.startsWith('//') || (tok.startsWith('#') && (lang === 'python' || lang === 'py' || lang === 'bash' || lang === 'sh' || lang === 'shell'))) {
      parts.push({ text: tok, cls: 'text-ink-muted italic' });
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      parts.push({ text: tok, cls: 'text-success' });
    } else if (KEYWORD_SET.has(tok)) {
      parts.push({ text: tok, cls: 'text-info font-medium' });
    } else if (/^\d/.test(tok)) {
      parts.push({ text: tok, cls: 'text-warning' });
    } else {
      parts.push({ text: tok });
    }
    lastIdx = m.index + tok.length;
  }

  if (lastIdx < line.length) {
    parts.push({ text: line.slice(lastIdx) });
  }

  return (
    <>
      {parts.map((p, idx) =>
        p.cls ? (
          <span key={idx} className={p.cls}>
            {p.text}
          </span>
        ) : (
          <Fragment key={idx}>{p.text}</Fragment>
        )
      )}
    </>
  );
}

function MermaidNodePill({ node }: { node: MermaidNode }) {
  const shapeClass =
    node.shape === 'diamond'
      ? 'rounded-[10px] border-accent/60 bg-accent/10 text-ink font-semibold'
      : node.shape === 'circle'
        ? 'rounded-full border-info/55 bg-info/10 text-ink font-semibold'
        : node.shape === 'round'
          ? 'rounded-full border-hairline bg-surface-card text-ink'
          : 'rounded-[9px] border-hairline bg-surface-card text-ink';

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center border px-3 py-1.5 text-xs leading-snug shadow-2xs',
        shapeClass
      )}
    >
      {node.shape === 'diamond' ? (
        <span aria-hidden="true" className="me-1.5 text-[10px] text-accent">
          {'\u25C6'}
        </span>
      ) : null}
      <span>{node.label}</span>
    </span>
  );
}

function MermaidFlowDiagram({ chart }: { chart: MermaidFlowchart }) {
  const nodeById = useMemo(
    () => new Map(chart.nodes.map((n) => [n.id, n])),
    [chart.nodes]
  );

  // Build simple BFS topological layers for crisp left-to-right or top-down flow layout
  const { layers, edgeMap } = useMemo(() => {
    const incoming = new Map<string, number>();
    const outgoing = new Map<string, Array<{ to: string; label?: string }>>();
    for (const n of chart.nodes) {
      incoming.set(n.id, 0);
      outgoing.set(n.id, []);
    }
    for (const e of chart.edges) {
      incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
      outgoing.get(e.from)?.push({ to: e.to, label: e.label });
    }

    const depth = new Map<string, number>();
    const queue = chart.nodes
      .filter((n) => (incoming.get(n.id) ?? 0) === 0)
      .map((n) => n.id);
    if (queue.length === 0 && chart.nodes[0]) queue.push(chart.nodes[0].id);
    for (const q of queue) depth.set(q, 0);

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++]!;
      const curDepth = depth.get(cur) ?? 0;
      for (const edge of outgoing.get(cur) ?? []) {
        const nextDepth = curDepth + 1;
        if (!depth.has(edge.to) || (depth.get(edge.to) ?? 0) < nextDepth) {
          depth.set(edge.to, Math.min(nextDepth, chart.nodes.length));
          queue.push(edge.to);
        }
      }
    }
    for (const n of chart.nodes) {
      if (!depth.has(n.id)) depth.set(n.id, 0);
    }

    const grouped = new Map<number, MermaidNode[]>();
    for (const n of chart.nodes) {
      const d = depth.get(n.id) ?? 0;
      const list = grouped.get(d) ?? [];
      list.push(n);
      grouped.set(d, list);
    }
    const sortedLayers = Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, list]) => list);

    return { layers: sortedLayers, edgeMap: outgoing };
  }, [chart]);

  const isHorizontal = chart.direction === 'LR' || chart.direction === 'RL';

  return (
    <div dir="ltr" className="space-y-3 p-4">
      <div
        className={cn(
          'flex items-center justify-center gap-3 overflow-x-auto py-1',
          isHorizontal ? 'flex-row flex-wrap' : 'flex-col'
        )}
      >
        {layers.map((layerNodes, lIdx) => (
          <Fragment key={lIdx}>
            {lIdx > 0 ? (
              <span
                aria-hidden="true"
                className="select-none font-mono text-sm font-semibold text-accent"
              >
                {isHorizontal ? '\u2192' : '\u2193'}
              </span>
            ) : null}
            <div
              className={cn(
                'flex items-center gap-2',
                isHorizontal ? 'flex-col' : 'flex-row flex-wrap justify-center'
              )}
            >
              {layerNodes.map((node) => (
                <MermaidNodePill key={node.id} node={node} />
              ))}
            </div>
          </Fragment>
        ))}
      </div>

      {/* Explicit transition summary pills when branches carry labels (e.g. Yes / No, Valid / Invalid) */}
      {chart.edges.some((e) => e.label) ? (
        <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-hairline/70 pt-2.5">
          {chart.edges
            .filter((e) => e.label)
            .map((e, idx) => {
              const fromNode = nodeById.get(e.from);
              const toNode = nodeById.get(e.to);
              const labelCount = edgeMap.get(e.from)?.length ?? 0;
              return (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface-subtle/80 px-2.5 py-0.5 text-[11px] text-ink-secondary"
                >
                  {labelCount > 1 && fromNode ? (
                    <span className="font-medium text-ink">{fromNode.label}</span>
                  ) : null}
                  <span className="rounded bg-accent/14 px-1.5 py-[1px] font-mono text-[10px] font-semibold text-accent">
                    {e.label}
                  </span>
                  <span aria-hidden="true" className="text-ink-muted">
                    {'\u2192'}
                  </span>
                  <span className="font-medium text-ink">{toNode?.label ?? e.to}</span>
                </span>
              );
            })}
        </div>
      ) : null}
    </div>
  );
}

export function CodeCard({ language, code }: { language: string; code: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const langLower = language.toLowerCase();

  const mermaidChart = useMemo(
    () => (langLower === 'mermaid' ? parseMermaidFlowchart(code) : null),
    [langLower, code]
  );
  const [showMermaidSource, setShowMermaidSource] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const lines = useMemo(() => code.split('\n'), [code]);
  const isDiff = langLower === 'diff';

  return (
    <div
      dir="ltr"
      className="my-4 overflow-hidden rounded-[12px] border border-hairline bg-[hsl(var(--sg-card-bg))] text-left"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hairline bg-[hsl(var(--sg-table-head))] px-3.5 py-1.5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
          {language}
        </span>
        <div className="flex items-center gap-1">
          {mermaidChart ? (
            <button
              type="button"
              onClick={() => setShowMermaidSource((prev) => !prev)}
              className="inline-flex cursor-pointer items-center rounded-[6px] px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              {showMermaidSource
                ? t('chapter.studyGuide.viewDiagram')
                : t('chapter.studyGuide.viewSource')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            {copied ? <IconCheck size={13} className="text-success" /> : <IconCopy size={13} />}
            <span>
              {copied ? t('chapter.studyGuide.copiedCode') : t('chapter.studyGuide.copyCode')}
            </span>
          </button>
        </div>
      </div>

      {mermaidChart && !showMermaidSource ? (
        <MermaidFlowDiagram chart={mermaidChart} />
      ) : isDiff ? (
        <pre className="sd-scroll-quiet overflow-x-auto py-3 font-mono text-[0.84em] leading-relaxed">
          <code>
            {lines.map((ln, idx) => {
              const isAdd = ln.startsWith('+') && !ln.startsWith('+++');
              const isDel = ln.startsWith('-') && !ln.startsWith('---');
              const isHunk = ln.startsWith('@@');
              return (
                <span
                  key={idx}
                  className={cn(
                    'block px-4',
                    isAdd
                      ? 'bg-success/12 text-success'
                      : isDel
                        ? 'bg-danger/12 text-danger'
                        : isHunk
                          ? 'bg-info/12 text-info'
                          : 'text-[hsl(var(--sg-prose))]'
                  )}
                >
                  {ln || ' '}
                </span>
              );
            })}
          </code>
        </pre>
      ) : (
        <pre className="sd-scroll-quiet overflow-x-auto p-4 font-mono text-[0.84em] leading-relaxed text-[hsl(var(--sg-prose))]">
          <code>
            {lines.map((ln, idx) => (
              <Fragment key={idx}>
                {idx > 0 ? '\n' : null}
                <HighlightedCodeLine line={ln} language={language} />
              </Fragment>
            ))}
          </code>
        </pre>
      )}
    </div>
  );
}
