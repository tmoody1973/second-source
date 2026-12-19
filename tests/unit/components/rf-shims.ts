// The smallest browser pieces React Flow asks of jsdom (reactflow.dev/learn/advanced-use/testing). React Flow itself is not mocked.
class ResizeObserverShim {
  constructor(private readonly cb: ResizeObserverCallback) {}
  observe(target: Element): void {
    setTimeout(() => this.cb([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver), 0);
  }
  unobserve(): void {}
  disconnect(): void {}
}
class DOMMatrixReadOnlyShim {
  m22: number;
  constructor(transform?: string) {
    const scale = transform?.match(/scale\(([1-9.])\)/)?.[1];
    this.m22 = scale !== undefined ? +scale : 1;
  }
}

export function installReactFlowShims(): void {
  const g = globalThis as Record<string, unknown>;
  g.ResizeObserver = ResizeObserverShim;
  g.DOMMatrixReadOnly = DOMMatrixReadOnlyShim;
  Object.defineProperties(HTMLElement.prototype, {
    offsetHeight: { configurable: true, get() { return parseFloat((this as HTMLElement).style.height) || 1; } },
    offsetWidth: { configurable: true, get() { return parseFloat((this as HTMLElement).style.width) || 1; } },
  });
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 });
}
