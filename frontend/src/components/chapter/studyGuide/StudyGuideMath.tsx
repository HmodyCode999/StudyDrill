import { Fragment, useMemo } from 'react';
import { parseLatexMath, type MathNode } from '@/engine/studyGuide';
import { cn } from '@/engine/theme';

function MathNodes({ nodes, compact = false }: { nodes: MathNode[]; compact?: boolean }) {
  return (
    <>
      {nodes.map((node, idx) => (
        <MathNodeView key={idx} node={node} compact={compact} />
      ))}
    </>
  );
}

function MathNodeView({ node, compact = false }: { node: MathNode; compact?: boolean }) {
  switch (node.kind) {
    case 'text': {
      const isOperator = /^[=+\u2212<>±\u00B1\u2264\u2265\u2260\u2248\u00D7\u00F7\u2192\u2190\u21D2]$/.test(
        node.value
      );
      if (isOperator) {
        return <span className="mx-[0.22em] not-italic">{node.value}</span>;
      }
      return (
        <span className={node.upright ? 'not-italic' : 'italic'}>
          {node.value}
        </span>
      );
    }

    case 'op':
      return <span className="mx-[0.16em] not-italic">{node.value}</span>;

    case 'space': {
      const w =
        node.size === 'qquad'
          ? 'w-6'
          : node.size === 'quad'
            ? 'w-3.5'
            : node.size === 'med'
              ? 'w-1.5'
              : 'w-1';
      return <span className={cn('inline-block', w)} aria-hidden="true" />;
    }

    case 'group':
      return <MathNodes nodes={node.nodes} compact={compact} />;

    case 'frac':
      return (
        <span className="mx-0.5 inline-flex flex-col items-center align-middle leading-tight">
          <span
            className={cn(
              'border-b border-current px-1 pb-[1px]',
              compact ? 'text-[0.82em]' : 'text-[0.9em]'
            )}
          >
            <MathNodes nodes={node.num} compact />
          </span>
          <span className={cn('px-1 pt-[1px]', compact ? 'text-[0.82em]' : 'text-[0.9em]')}>
            <MathNodes nodes={node.den} compact />
          </span>
        </span>
      );

    case 'sqrt':
      return (
        <span className="inline-flex items-stretch align-middle">
          {node.index && node.index.length > 0 ? (
            <sup className="me-[-0.1em] text-[0.65em] not-italic">
              <MathNodes nodes={node.index} compact />
            </sup>
          ) : null}
          <span className="me-[1px] select-none not-italic text-[1.08em] leading-none">
            {'\u221A'}
          </span>
          <span className="inline-flex items-center border-t border-current px-1 pt-[1px]">
            <MathNodes nodes={node.body} compact />
          </span>
        </span>
      );

    case 'script':
      return (
        <span className="inline-flex items-baseline">
          <MathNodeView node={node.base} compact={compact} />
          {node.sub && node.sup ? (
            <span className="ms-[0.06em] inline-flex flex-col text-[0.7em] leading-none align-middle">
              <span>
                <MathNodes nodes={node.sup} compact />
              </span>
              <span className="mt-[2px]">
                <MathNodes nodes={node.sub} compact />
              </span>
            </span>
          ) : node.sup ? (
            <sup className="ms-[0.05em] text-[0.72em] leading-none">
              <MathNodes nodes={node.sup} compact />
            </sup>
          ) : node.sub ? (
            <sub className="ms-[0.05em] text-[0.72em] leading-none">
              <MathNodes nodes={node.sub} compact />
            </sub>
          ) : null}
        </span>
      );

    case 'bigop':
      return (
        <span className="mx-1 inline-flex flex-col items-center align-middle leading-none">
          {node.sup ? (
            <span className="mb-0.5 text-[0.68em]">
              <MathNodes nodes={node.sup} compact />
            </span>
          ) : null}
          <span className={cn('not-italic leading-none', compact ? 'text-[1.25em]' : 'text-[1.55em]')}>
            {node.symbol}
          </span>
          {node.sub ? (
            <span className="mt-0.5 text-[0.68em]">
              <MathNodes nodes={node.sub} compact />
            </span>
          ) : null}
        </span>
      );

    case 'matrix': {
      const borderClass =
        node.delim === 'bracket'
          ? 'border-x-2 border-current rounded-[2px] px-2'
          : node.delim === 'paren'
            ? 'border-x-2 border-current rounded-[10px] px-2.5'
            : node.delim === 'bar'
              ? 'border-x border-current px-2'
              : 'px-1';
      return (
        <span
          className={cn(
            'mx-1 inline-inline-grid inline-flex flex-col gap-1 py-0.5 align-middle',
            borderClass
          )}
        >
          {node.rows.map((row, rIdx) => (
            <span key={rIdx} className="flex items-center justify-center gap-3">
              {row.map((cell, cIdx) => (
                <span key={cIdx} className="min-w-[1.2em] text-center">
                  <MathNodes nodes={cell} compact />
                </span>
              ))}
            </span>
          ))}
        </span>
      );
    }

    case 'cases':
      return (
        <span className="mx-1 inline-flex items-stretch align-middle">
          <span
            aria-hidden="true"
            className="me-1.5 flex items-center text-[2em] font-light leading-none not-italic text-ink-muted"
          >
            {'{'}
          </span>
          <span className="inline-flex flex-col justify-center gap-1.5 text-left">
            {node.rows.map((row, rIdx) => (
              <span key={rIdx} className="flex items-baseline gap-4">
                <span className="min-w-[3.2em]">
                  <MathNodes nodes={row.expr} compact />
                </span>
                {row.cond.length > 0 ? (
                  <span className="text-[0.92em] text-ink-secondary">
                    <MathNodes nodes={row.cond} compact />
                  </span>
                ) : null}
              </span>
            ))}
          </span>
        </span>
      );
  }
}

export function InlineMath({ latex }: { latex: string }) {
  const nodes = useMemo(() => parseLatexMath(latex), [latex]);
  return (
    <span
      dir="ltr"
      className="mx-0.5 inline-flex items-baseline rounded-[5px] bg-[hsl(var(--sg-code-bg)/0.65)] px-1.5 py-[1px] font-serif text-[1.02em] text-[hsl(var(--sg-prose-strong))]"
    >
      <MathNodes nodes={nodes} compact />
    </span>
  );
}

export function DisplayMathCard({ latex }: { latex: string }) {
  const nodes = useMemo(() => parseLatexMath(latex), [latex]);
  return (
    <div
      dir="ltr"
      className="sd-scroll-quiet my-4 overflow-x-auto rounded-[12px] border border-hairline bg-[hsl(var(--sg-card-bg))] px-5 py-4 text-center font-serif text-[1.14em] leading-relaxed text-[hsl(var(--sg-prose-strong))]"
    >
      <div className="inline-flex flex-wrap items-center justify-center gap-y-2">
        <Fragment>
          <MathNodes nodes={nodes} />
        </Fragment>
      </div>
    </div>
  );
}
