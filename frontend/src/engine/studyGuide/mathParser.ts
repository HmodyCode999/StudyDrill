/**
 * Lightweight, zero-dependency LaTeX math AST parser for StudyDrill.
 * Handles inline and display math from ChatGPT, Gemini, and Claude:
 * - Fractions (\frac{a}{b})
 * - Roots (\sqrt{x}, \sqrt[n]{x})
 * - Big operators with limits (\sum_{i=1}^{n}, \prod, \int)
 * - Superscripts (^) and subscripts (_)
 * - Matrices (\begin{bmatrix|pmatrix|vmatrix|matrix}...\end{...})
 * - Piecewise functions (\begin{cases}...\end{cases})
 * - \text{...}, operators (\log, \sin, \cos, \lim), Greek letters & math symbols
 */

export type MathNode =
  | { kind: 'text'; value: string; upright?: boolean }
  | { kind: 'op'; value: string }
  | { kind: 'space'; size: 'thin' | 'med' | 'quad' | 'qquad' }
  | { kind: 'group'; nodes: MathNode[] }
  | { kind: 'frac'; num: MathNode[]; den: MathNode[] }
  | { kind: 'sqrt'; index?: MathNode[]; body: MathNode[] }
  | { kind: 'script'; base: MathNode; sup?: MathNode[]; sub?: MathNode[] }
  | { kind: 'bigop'; symbol: string; sub?: MathNode[]; sup?: MathNode[] }
  | { kind: 'matrix'; delim: 'bracket' | 'paren' | 'bar' | 'none'; rows: MathNode[][][] }
  | { kind: 'cases'; rows: Array<{ expr: MathNode[]; cond: MathNode[] }> };

const SYMBOLS: Record<string, string> = {
  alpha: '\u03B1',
  beta: '\u03B2',
  gamma: '\u03B3',
  delta: '\u03B4',
  epsilon: '\u03B5',
  varepsilon: '\u03B5',
  zeta: '\u03B6',
  eta: '\u03B7',
  theta: '\u03B8',
  lambda: '\u03BB',
  mu: '\u03BC',
  nu: '\u03BD',
  xi: '\u03BE',
  pi: '\u03C0',
  rho: '\u03C1',
  sigma: '\u03C3',
  tau: '\u03C4',
  phi: '\u03C6',
  varphi: '\u03C6',
  chi: '\u03C7',
  psi: '\u03C8',
  omega: '\u03C9',
  Gamma: '\u0393',
  Delta: '\u0394',
  Theta: '\u0398',
  Lambda: '\u039B',
  Pi: '\u03A0',
  Sigma: '\u03A3',
  Phi: '\u03A6',
  Omega: '\u03A9',
  pm: '\u00B1',
  mp: '\u2213',
  times: '\u00D7',
  div: '\u00F7',
  cdot: '\u00B7',
  dots: '\u2026',
  ldots: '\u2026',
  cdots: '\u22EF',
  le: '\u2264',
  leq: '\u2264',
  ge: '\u2265',
  geq: '\u2265',
  ne: '\u2260',
  neq: '\u2260',
  approx: '\u2248',
  equiv: '\u2261',
  sim: '\u223C',
  infty: '\u221E',
  partial: '\u2202',
  nabla: '\u2207',
  forall: '\u2200',
  exists: '\u2203',
  in: '\u2208',
  notin: '\u2209',
  subset: '\u2282',
  subseteq: '\u2286',
  cup: '\u222A',
  cap: '\u2229',
  to: '\u2192',
  rightarrow: '\u2192',
  leftarrow: '\u2190',
  Rightarrow: '\u21D2',
  Leftarrow: '\u21D0',
  Leftrightarrow: '\u21D4',
  iff: '\u21D4',
  degree: '\u00B0',
  angle: '\u2220',
  perp: '\u22A5',
  parallel: '\u2225',
  land: '\u2227',
  lor: '\u2228',
  neg: '\u00AC',
};

const BIG_OPS: Record<string, string> = {
  sum: '\u2211',
  prod: '\u220F',
  int: '\u222B',
  iint: '\u222C',
  oint: '\u222E',
  bigcup: '\u22C3',
  bigcap: '\u22C2',
};

const FUNCTION_OPS = new Set([
  'log',
  'ln',
  'exp',
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'lim',
  'max',
  'min',
  'sup',
  'inf',
  'mod',
  'det',
  'gcd',
  'lcm',
]);

/** Normalizes ChatGPT's escaped underscores inside math (e.g. \sum\_{i=1}^{n}). */
export function normalizeLatexInput(raw: string): string {
  return raw
    .trim()
    .replace(/\\_/g, '_')
    .replace(/\\left\s*([()[\]|{.])/g, (_, d: string) => (d === '.' ? '' : d))
    .replace(/\\right\s*([()[\]|}.])/g, (_, d: string) => (d === '.' ? '' : d));
}

class LatexCursor {
  readonly src: string;
  pos = 0;

  constructor(src: string) {
    this.src = src;
  }

  get done(): boolean {
    return this.pos >= this.src.length;
  }

  peek(offset = 0): string {
    return this.src[this.pos + offset] ?? '';
  }

  skipSpaces(): void {
    while (!this.done && /\s/.test(this.peek())) {
      this.pos += 1;
    }
  }

  readCommand(): string {
    // Assumes current char is '\'
    this.pos += 1;
    if (this.done) return '';
    const ch = this.peek();
    if (!/[A-Za-z]/.test(ch)) {
      this.pos += 1;
      return ch;
    }
    const start = this.pos;
    while (!this.done && /[A-Za-z]/.test(this.peek())) {
      this.pos += 1;
    }
    return this.src.slice(start, this.pos);
  }

  readBraceRaw(): string {
    this.skipSpaces();
    if (this.peek() !== '{') return '';
    this.pos += 1;
    let depth = 1;
    const start = this.pos;
    while (!this.done && depth > 0) {
      const ch = this.peek();
      if (ch === '\\') {
        this.pos += 2;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      this.pos += 1;
    }
    return this.src.slice(start, depth === 0 ? this.pos - 1 : this.pos);
  }

  readBracketRaw(): string | null {
    this.skipSpaces();
    if (this.peek() !== '[') return null;
    this.pos += 1;
    let depth = 1;
    const start = this.pos;
    while (!this.done && depth > 0) {
      const ch = this.peek();
      if (ch === '[') depth += 1;
      else if (ch === ']') depth -= 1;
      this.pos += 1;
    }
    return this.src.slice(start, depth === 0 ? this.pos - 1 : this.pos);
  }

  readArgumentNodes(): MathNode[] {
    this.skipSpaces();
    if (this.done) return [];
    if (this.peek() === '{') {
      return parseLatexMath(this.readBraceRaw());
    }
    const atom = this.readAtom();
    return atom ? [atom] : [];
  }

  readAtom(): MathNode | null {
    this.skipSpaces();
    if (this.done) return null;
    const ch = this.peek();

    if (ch === '{') {
      return { kind: 'group', nodes: parseLatexMath(this.readBraceRaw()) };
    }

    if (ch === '\\') {
      const cmd = this.readCommand();
      if (!cmd) return null;

      if (cmd === ',' || cmd === ';') return { kind: 'space', size: 'thin' };
      if (cmd === ':') return { kind: 'space', size: 'med' };
      if (cmd === 'quad') return { kind: 'space', size: 'quad' };
      if (cmd === 'qquad') return { kind: 'space', size: 'qquad' };
      if (cmd === ' ' || cmd === '!') return { kind: 'space', size: 'thin' };
      if (cmd === '{' || cmd === '}' || cmd === '%' || cmd === '$' || cmd === '#') {
        return { kind: 'text', value: cmd };
      }

      if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathbf' || cmd === 'textbf') {
        const inner = this.readBraceRaw();
        return { kind: 'text', value: inner, upright: true };
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = this.readArgumentNodes();
        const den = this.readArgumentNodes();
        return { kind: 'frac', num, den };
      }

      if (cmd === 'sqrt') {
        const idxRaw = this.readBracketRaw();
        const body = this.readArgumentNodes();
        return {
          kind: 'sqrt',
          index: idxRaw ? parseLatexMath(idxRaw) : undefined,
          body,
        };
      }

      if (cmd === 'begin') {
        const env = this.readBraceRaw().trim();
        const endToken = `\\end{${env}}`;
        const endPos = this.src.indexOf(endToken, this.pos);
        const body =
          endPos === -1 ? this.src.slice(this.pos) : this.src.slice(this.pos, endPos);
        this.pos = endPos === -1 ? this.src.length : endPos + endToken.length;

        const rawRows = body
          .split(/\\\\/)
          .map((r) => r.trim())
          .filter(Boolean);

        if (env === 'cases') {
          return {
            kind: 'cases',
            rows: rawRows.map((row) => {
              const [exprRaw = '', condRaw = ''] = row.split('&');
              return {
                expr: parseLatexMath(exprRaw),
                cond: parseLatexMath(condRaw),
              };
            }),
          };
        }

        const delim: 'bracket' | 'paren' | 'bar' | 'none' =
          env === 'bmatrix'
            ? 'bracket'
            : env === 'pmatrix'
              ? 'paren'
              : env === 'vmatrix'
                ? 'bar'
                : 'none';
        return {
          kind: 'matrix',
          delim,
          rows: rawRows.map((row) => row.split('&').map((cell) => parseLatexMath(cell))),
        };
      }

      if (BIG_OPS[cmd]) {
        return { kind: 'bigop', symbol: BIG_OPS[cmd]! };
      }

      if (FUNCTION_OPS.has(cmd)) {
        return { kind: 'op', value: cmd };
      }

      if (SYMBOLS[cmd]) {
        return { kind: 'text', value: SYMBOLS[cmd]!, upright: true };
      }

      // Unknown command -> show command name cleanly
      return { kind: 'text', value: cmd, upright: true };
    }

    if ('=+-<>(),;:[]|!'.includes(ch)) {
      this.pos += 1;
      const mapped = ch === '-' ? '\u2212' : ch;
      return { kind: 'text', value: mapped, upright: true };
    }

    // Read a single alphanumeric token so x^2 attaches only to 'x'
    this.pos += 1;
    return { kind: 'text', value: ch, upright: /\d/.test(ch) };
  }
}

export function parseLatexMath(raw: string): MathNode[] {
  const src = normalizeLatexInput(raw);
  const cursor = new LatexCursor(src);
  const nodes: MathNode[] = [];

  while (!cursor.done) {
    cursor.skipSpaces();
    if (cursor.done) break;

    const ch = cursor.peek();
    if (ch === '^' || ch === '_') {
      cursor.pos += 1;
      const scriptNodes = cursor.readArgumentNodes();
      const prev = nodes[nodes.length - 1];
      if (prev && prev.kind === 'bigop') {
        if (ch === '^') prev.sup = scriptNodes;
        else prev.sub = scriptNodes;
      } else if (prev && prev.kind === 'script') {
        if (ch === '^') prev.sup = scriptNodes;
        else prev.sub = scriptNodes;
      } else if (prev) {
        nodes[nodes.length - 1] = {
          kind: 'script',
          base: prev,
          sup: ch === '^' ? scriptNodes : undefined,
          sub: ch === '_' ? scriptNodes : undefined,
        };
      } else {
        nodes.push({
          kind: 'script',
          base: { kind: 'text', value: '' },
          sup: ch === '^' ? scriptNodes : undefined,
          sub: ch === '_' ? scriptNodes : undefined,
        });
      }
      continue;
    }

    const atom = cursor.readAtom();
    if (atom) {
      nodes.push(atom);
    }
  }

  return nodes;
}
