/**
 * Lightweight pure-TS Mermaid flowchart/graph parser for StudyDrill.
 * Parses standard AI-generated diagrams (e.g. `flowchart LR` / `graph TD`)
 * into a structured graph so StudyGuideRenderer can display a clean,
 * theme-native visual diagram with zero external Mermaid bundle overhead.
 */

export type MermaidNodeShape = 'rect' | 'round' | 'diamond' | 'circle';

export interface MermaidNode {
  id: string;
  label: string;
  shape: MermaidNodeShape;
}

export interface MermaidEdge {
  from: string;
  to: string;
  label?: string;
}

export interface MermaidFlowchart {
  direction: 'LR' | 'RL' | 'TD' | 'TB';
  nodes: MermaidNode[];
  edges: MermaidEdge[];
}

const HEADER_RE = /^(?:flowchart|graph)\s+(LR|RL|TD|TB)\s*$/i;
const EDGE_RE =
  /^(.+?)\s*(?:-->|==>|-.->|---)\s*(?:\|([^|]+)\|\s*)?(.+)$/;

function parseNodeToken(raw: string): MermaidNode | null {
  const token = raw.trim().replace(/;$/, '').trim();
  if (!token) return null;

  // Circle: ID((Label))
  let m = /^([A-Za-z0-9_-]+)\(\((.+)\)\)$/.exec(token);
  if (m) return { id: m[1]!, label: stripQuotes(m[2]!), shape: 'circle' };

  // Diamond: ID{Label}
  m = /^([A-Za-z0-9_-]+)\{(.+)\}$/.exec(token);
  if (m) return { id: m[1]!, label: stripQuotes(m[2]!), shape: 'diamond' };

  // Rounded rect: ID(Label)
  m = /^([A-Za-z0-9_-]+)\((.+)\)$/.exec(token);
  if (m) return { id: m[1]!, label: stripQuotes(m[2]!), shape: 'round' };

  // Rectangle: ID[Label]
  m = /^([A-Za-z0-9_-]+)\[(.+)\]$/.exec(token);
  if (m) return { id: m[1]!, label: stripQuotes(m[2]!), shape: 'rect' };

  // Bare node ID
  m = /^([A-Za-z0-9_-]+)$/.exec(token);
  if (m) return { id: m[1]!, label: m[1]!, shape: 'rect' };

  return null;
}

function stripQuotes(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

export function parseMermaidFlowchart(code: string): MermaidFlowchart | null {
  const lines = code
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  if (lines.length < 2) return null;
  const headerMatch = HEADER_RE.exec(lines[0]!);
  if (!headerMatch) return null;

  const direction = headerMatch[1]!.toUpperCase() as MermaidFlowchart['direction'];
  const nodeMap = new Map<string, MermaidNode>();
  const edges: MermaidEdge[] = [];

  const upsertNode = (n: MermaidNode) => {
    const existing = nodeMap.get(n.id);
    if (!existing) {
      nodeMap.set(n.id, n);
    } else if (existing.label === existing.id && n.label !== n.id) {
      nodeMap.set(n.id, n);
    }
  };

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (/^(?:style|classDef|class|subgraph|end|click)\b/i.test(line)) {
      continue;
    }

    const edgeMatch = EDGE_RE.exec(line);
    if (edgeMatch) {
      const left = parseNodeToken(edgeMatch[1]!);
      const right = parseNodeToken(edgeMatch[3]!);
      if (!left || !right) return null;
      upsertNode(left);
      upsertNode(right);
      edges.push({
        from: left.id,
        to: right.id,
        label: edgeMatch[2]?.trim() || undefined,
      });
      continue;
    }

    const solo = parseNodeToken(line);
    if (solo) {
      upsertNode(solo);
      continue;
    }

    // Unsupported Mermaid construct -> let caller fall back cleanly to CodeCard
    return null;
  }

  if (nodeMap.size === 0 || edges.length === 0) return null;

  return {
    direction,
    nodes: Array.from(nodeMap.values()),
    edges,
  };
}
