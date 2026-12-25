import { createElement, useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { VectorNode } from '../artwork/types';

const URL_ID_RE = /^url\(#([^)]+)\)$/;

/**
 * Recursively renders a serialized SVG VectorNode while rewriting `url(#id)`
 * references through `resolveId` so multiple instances never collide on DOM IDs.
 */
export function renderVectorNode(
  node: VectorNode,
  resolveId: (rawId: string) => string,
  key?: string | number
): ReactNode {
  const props: Record<string, unknown> = {};
  if (key !== undefined) {
    props.key = key;
  }

  for (const [attrKey, rawValue] of Object.entries(node.attrs)) {
    if (attrKey === 'id') {
      props[attrKey] = resolveId(rawValue);
      continue;
    }
    const match = URL_ID_RE.exec(rawValue);
    props[attrKey] = match?.[1] ? `url(#${resolveId(match[1])})` : rawValue;
  }

  const children = node.children?.map((child, idx) =>
    renderVectorNode(child, resolveId, idx)
  );

  return createElement(node.tag, props, children);
}

/** Checks user OS reduced-motion preference safely (SSR/JSDOM safe). */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Tracks whether an element is currently visible in the viewport using
 * IntersectionObserver so off-screen vector animations pause automatically.
 */
export function useInViewport(ref: RefObject<Element | null>, enabled: boolean): boolean {
  const [inView, setInView] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setInView(false);
      return;
    }
    const target = ref.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { rootMargin: '80px 0px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [ref, enabled]);

  return inView;
}
