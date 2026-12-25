export interface VectorPath {
  readonly d: string;
  readonly fill?: string;
  readonly opacity?: string;
  readonly stroke?: string;
  readonly strokeWidth?: string;
}

export interface VectorNode {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children?: readonly VectorNode[];
}

export interface EmblemSlot {
  readonly emblem: true;
  readonly transform: string;
}
