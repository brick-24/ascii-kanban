import "@testing-library/jest-dom/vitest";

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => {
    const maxWidthMatch = /\(\s*max-width:\s*(\d+(?:\.\d+)?)px\s*\)/i.exec(query);
    const getMatches = () =>
      maxWidthMatch?.[1] !== undefined ? window.innerWidth <= Number(maxWidthMatch[1]) : false;

    return {
      get matches() {
        return getMatches();
      },
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    };
  },
});

if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverShim implements ResizeObserver {
    private readonly callback: ResizeObserverCallback;

    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }

    observe(target: Element): void {
      this.callback(
        [
          {
            target,
            contentRect: {
              width: 480,
              height: 240,
              top: 0,
              left: 0,
              bottom: 240,
              right: 480,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            },
          } as unknown as ResizeObserverEntry,
        ],
        this as unknown as ResizeObserver,
      );
    }

    unobserve(): void {}

    disconnect(): void {}
  }

  Object.defineProperty(globalThis, "ResizeObserver", {
    writable: true,
    configurable: true,
    value: ResizeObserverShim,
  });
}

if (typeof window.ResizeObserver === "undefined") {
  Object.defineProperty(window, "ResizeObserver", {
    writable: true,
    configurable: true,
    value: globalThis.ResizeObserver,
  });
}

if (typeof Element !== "undefined") {
  if (typeof Element.prototype.hasPointerCapture === "undefined") {
    Object.defineProperty(Element.prototype, "hasPointerCapture", {
      writable: true,
      configurable: true,
      value: () => false,
    });
  }

  if (typeof Element.prototype.setPointerCapture === "undefined") {
    Object.defineProperty(Element.prototype, "setPointerCapture", {
      writable: true,
      configurable: true,
      value: () => {},
    });
  }

  if (typeof Element.prototype.releasePointerCapture === "undefined") {
    Object.defineProperty(Element.prototype, "releasePointerCapture", {
      writable: true,
      configurable: true,
      value: () => {},
    });
  }

  if (typeof Element.prototype.scrollIntoView === "undefined") {
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      writable: true,
      configurable: true,
      value: () => {},
    });
  }
}

if (typeof globalThis.DOMRect === "undefined") {
  class DOMRectShim implements DOMRect {
    x: number;
    y: number;
    width: number;
    height: number;

    constructor(x = 0, y = 0, width = 0, height = 0) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
    }

    get top() {
      return Math.min(this.y, this.y + this.height);
    }

    get left() {
      return Math.min(this.x, this.x + this.width);
    }

    get right() {
      return Math.max(this.x, this.x + this.width);
    }

    get bottom() {
      return Math.max(this.y, this.y + this.height);
    }

    toJSON() {
      return {
        x: this.x,
        y: this.y,
        width: this.width,
        height: this.height,
        top: this.top,
        right: this.right,
        bottom: this.bottom,
        left: this.left,
      };
    }

    static fromRect(other?: DOMRectInit): DOMRect {
      return new DOMRectShim(other?.x ?? 0, other?.y ?? 0, other?.width ?? 0, other?.height ?? 0);
    }
  }

  Object.defineProperty(globalThis, "DOMRect", {
    writable: true,
    configurable: true,
    value: DOMRectShim,
  });
} else if (typeof globalThis.DOMRect.fromRect !== "function") {
  Object.defineProperty(globalThis.DOMRect, "fromRect", {
    writable: true,
    configurable: true,
    value: (other?: DOMRectInit): DOMRect =>
      new globalThis.DOMRect(other?.x ?? 0, other?.y ?? 0, other?.width ?? 0, other?.height ?? 0),
  });
}

if (typeof window.DOMRect === "undefined") {
  Object.defineProperty(window, "DOMRect", {
    writable: true,
    configurable: true,
    value: globalThis.DOMRect,
  });
}
