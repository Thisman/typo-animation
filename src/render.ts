import type {
  TypoAnimationController,
  TypoAnimationInstance,
  TypoAnimationSettings
} from "./index";

export interface NormalizedTypoAnimationSettings {
  root: HTMLElement;
  delay: number;
  offset: number;
  duration: number;
  easing: string;
}

const DEFAULT_DELAY = 40;
const DEFAULT_OFFSET = 8;
const DEFAULT_DURATION = 240;
const DEFAULT_EASING = "cubic-bezier(0.2, 0, 0, 1)";

export function normalizeSettings(
  settings: TypoAnimationSettings
): NormalizedTypoAnimationSettings {
  if (!settings || !isHTMLElement(settings.root)) {
    throw new TypeError("typoAnimation.show requires settings.root to be an HTMLElement.");
  }

  const normalized = {
    root: settings.root,
    delay: settings.delay ?? DEFAULT_DELAY,
    offset: settings.offset ?? DEFAULT_OFFSET,
    duration: settings.duration ?? DEFAULT_DURATION,
    easing: settings.easing ?? DEFAULT_EASING
  };

  assertNonNegativeFinite("delay", normalized.delay);
  assertNonNegativeFinite("offset", normalized.offset);
  assertNonNegativeFinite("duration", normalized.duration);

  return normalized;
}

export function shouldReduceMotion(): boolean {
  return Boolean(
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function renderStaticText(root: HTMLElement, text: string): void {
  const fragment = root.ownerDocument.createDocumentFragment();

  for (const segment of splitPreservingNewlines(text)) {
    if (segment === "\n") {
      fragment.append(root.ownerDocument.createElement("br"));
    } else {
      fragment.append(root.ownerDocument.createTextNode(segment));
    }
  }

  root.replaceChildren(fragment);
}

export function createAnimationRun(
  root: HTMLElement,
  text: string,
  settings: NormalizedTypoAnimationSettings,
  onSettle: () => void,
  onReset: () => TypoAnimationController
): TypoAnimationController & { isSettled(): boolean } {
  const spans = renderAnimatedText(root, text, settings);
  let settled = false;
  let finishTimer: ReturnType<typeof setTimeout> | undefined;
  let firstFrame = 0;
  let secondFrame = 0;
  let resolvePromise!: () => void;

  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
  });

  const settle = (cleanup: (targetSpans: HTMLSpanElement[]) => void) => {
    if (settled) {
      return;
    }

    settled = true;
    cancelAnimationFrame(firstFrame);
    cancelAnimationFrame(secondFrame);

    if (finishTimer !== undefined) {
      clearTimeout(finishTimer);
    }

    cleanup(spans);
    onSettle();
    resolvePromise();
  };

  const reveal = () => {
    if (settled) {
      return;
    }

    for (const span of spans) {
      span.style.opacity = "1";
      span.style.transform = "translateY(0)";
    }

    const totalDuration =
      settings.duration + Math.max(0, spans.length - 1) * settings.delay;

    finishTimer = setTimeout(() => settle(clearTransientStyles), totalDuration);
  };

  firstFrame = requestAnimationFrame(() => {
    secondFrame = requestAnimationFrame(reveal);
  });

  return {
    promise,
    cancel() {
      settle(freezeTransientStyles);
    },
    finish() {
      if (settled) {
        return;
      }

      for (const span of spans) {
        span.style.transitionDelay = "0ms";
        span.style.opacity = "1";
        span.style.transform = "translateY(0)";
      }

      settle(clearTransientStyles);
    },
    reset() {
      return onReset();
    },
    isSettled() {
      return settled;
    }
  };
}

type TextEntry = {
  node: Node;
  segment: string;
};

export function createIncrementalText(
  root: HTMLElement,
  settings: NormalizedTypoAnimationSettings,
  onDestroy: () => void
): TypoAnimationInstance {
  let entries: TextEntry[] = [];
  let destroyed = false;
  const frames = new Set<number>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  root.replaceChildren();

  const instance: TypoAnimationInstance = {
    root,
    getText() {
      return entries.map((entry) => entry.segment).join("");
    },
    setText(nextText: string) {
      if (destroyed) {
        return;
      }

      const nextSegments = segmentGraphemes(nextText);
      const currentSegments = entries.map((entry) => entry.segment);
      const { prefix, suffix } = findChangedRange(currentSegments, nextSegments);
      const removeCount = currentSegments.length - prefix - suffix;
      const insertSegments = nextSegments.slice(prefix, nextSegments.length - suffix);

      if (removeCount === 0 && insertSegments.length === 0) {
        return;
      }

      const anchor = suffix > 0 ? entries[currentSegments.length - suffix]?.node : null;

      if (removeCount > 0) {
        const removed = entries.splice(prefix, removeCount);
        animateRemoval(removed, settings, frames, timers);
      }

      if (insertSegments.length > 0) {
        const inserted = insertSegments.map((segment) =>
          createEntry(root, segment, settings)
        );
        entries.splice(prefix, 0, ...inserted);

        const fragment = root.ownerDocument.createDocumentFragment();
        for (const entry of inserted) {
          fragment.append(entry.node);
        }
        root.insertBefore(fragment, anchor);
        animateInsertion(inserted, settings, frames, timers);
      }
    },
    append(text: string) {
      instance.setText(instance.getText() + text);
    },
    insert(index: number, text: string) {
      const segments = entries.map((entry) => entry.segment);
      const safeIndex = clampIndex(index, segments.length);
      segments.splice(safeIndex, 0, ...segmentGraphemes(text));
      instance.setText(segments.join(""));
    },
    remove(index: number, count = 1) {
      const segments = entries.map((entry) => entry.segment);
      const safeIndex = clampIndex(index, segments.length);
      const safeCount = Math.max(0, Math.min(count, segments.length - safeIndex));

      if (safeCount === 0) {
        return;
      }

      segments.splice(safeIndex, safeCount);
      instance.setText(segments.join(""));
    },
    clear() {
      instance.setText("");
    },
    destroy() {
      if (destroyed) {
        return;
      }

      destroyed = true;

      for (const frame of frames) {
        cancelAnimationFrame(frame);
      }
      for (const timer of timers) {
        clearTimeout(timer);
      }

      frames.clear();
      timers.clear();
      entries = [];
      root.replaceChildren();
      onDestroy();
    }
  };

  return instance;
}

export function segmentGraphemes(text: string): string[] {
  const Segmenter = Intl.Segmenter;

  if (typeof Segmenter === "function") {
    return Array.from(
      new Segmenter(undefined, { granularity: "grapheme" }).segment(text),
      ({ segment }) => segment
    );
  }

  return Array.from(text);
}

function createEntry(
  root: HTMLElement,
  segment: string,
  settings: NormalizedTypoAnimationSettings
): TextEntry {
  if (segment === "\n") {
    return {
      segment,
      node: root.ownerDocument.createElement("br")
    };
  }

  const span = root.ownerDocument.createElement("span");
  span.textContent = segment;
  span.style.display = "inline-block";

  if (shouldReduceMotion()) {
    span.style.opacity = "1";
    span.style.transform = "translateY(0)";
  } else {
    span.style.opacity = "0";
    span.style.transform = `translateY(-${settings.offset}px)`;
    span.style.transitionProperty = "opacity, transform";
    span.style.transitionDuration = `${settings.duration}ms`;
    span.style.transitionTimingFunction = settings.easing;
    span.style.willChange = "opacity, transform";
  }

  return {
    segment,
    node: span
  };
}

function animateInsertion(
  inserted: TextEntry[],
  settings: NormalizedTypoAnimationSettings,
  frames: Set<number>,
  timers: Set<ReturnType<typeof setTimeout>>
): void {
  const spans = inserted
    .map((entry) => entry.node)
    .filter(isSpanElement);

  if (spans.length === 0 || shouldReduceMotion()) {
    clearTransientStyles(spans);
    return;
  }

  spans.forEach((span, index) => {
    span.style.transitionDelay = `${index * settings.delay}ms`;
  });

  const firstFrame = requestAnimationFrame(() => {
    frames.delete(firstFrame);

    const secondFrame = requestAnimationFrame(() => {
      frames.delete(secondFrame);

      for (const span of spans) {
        span.style.opacity = "1";
        span.style.transform = "translateY(0)";
      }

      const timer = setTimeout(() => {
        timers.delete(timer);
        clearTransientStyles(spans);
      }, settings.duration + Math.max(0, spans.length - 1) * settings.delay);

      timers.add(timer);
    });

    frames.add(secondFrame);
  });

  frames.add(firstFrame);
}

function animateRemoval(
  removed: TextEntry[],
  settings: NormalizedTypoAnimationSettings,
  frames: Set<number>,
  timers: Set<ReturnType<typeof setTimeout>>
): void {
  const spans = removed
    .map((entry) => entry.node)
    .filter(isSpanElement);
  const otherNodes = removed
    .map((entry) => entry.node)
    .filter((node) => !isSpanElement(node));

  if (shouldReduceMotion()) {
    removeNodes(removed.map((entry) => entry.node));
    return;
  }

  removeNodes(otherNodes);

  if (spans.length === 0) {
    return;
  }

  spans.forEach((span, index) => {
    const computed = span.ownerDocument.defaultView?.getComputedStyle(span);
    span.style.opacity = computed?.opacity || span.style.opacity || "1";
    span.style.transform = computed?.transform || span.style.transform || "translateY(0)";
    span.style.display = "inline-block";
    span.style.transitionProperty = "opacity, transform";
    span.style.transitionDuration = `${settings.duration}ms`;
    span.style.transitionTimingFunction = settings.easing;
    span.style.transitionDelay = `${index * settings.delay}ms`;
    span.style.willChange = "opacity, transform";
  });

  const firstFrame = requestAnimationFrame(() => {
    frames.delete(firstFrame);

    const secondFrame = requestAnimationFrame(() => {
      frames.delete(secondFrame);

      for (const span of spans) {
        span.style.opacity = "0";
        span.style.transform = `translateY(-${settings.offset}px)`;
      }

      const timer = setTimeout(() => {
        timers.delete(timer);
        removeNodes(spans);
      }, settings.duration + Math.max(0, spans.length - 1) * settings.delay);

      timers.add(timer);
    });

    frames.add(secondFrame);
  });

  frames.add(firstFrame);
}

function findChangedRange(
  current: string[],
  next: string[]
): { prefix: number; suffix: number } {
  let prefix = 0;

  while (
    prefix < current.length &&
    prefix < next.length &&
    current[prefix] === next[prefix]
  ) {
    prefix += 1;
  }

  let suffix = 0;

  while (
    suffix < current.length - prefix &&
    suffix < next.length - prefix &&
    current[current.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  return { prefix, suffix };
}

function removeNodes(nodes: Node[]): void {
  for (const node of nodes) {
    node.parentNode?.removeChild(node);
  }
}

function isSpanElement(node: Node): node is HTMLSpanElement {
  const SpanConstructor = node.ownerDocument?.defaultView?.HTMLSpanElement;
  return Boolean(SpanConstructor && node instanceof SpanConstructor);
}

function clampIndex(index: number, max: number): number {
  if (!Number.isFinite(index)) {
    return max;
  }

  return Math.max(0, Math.min(Math.trunc(index), max));
}

function renderAnimatedText(
  root: HTMLElement,
  text: string,
  settings: NormalizedTypoAnimationSettings
): HTMLSpanElement[] {
  const fragment = root.ownerDocument.createDocumentFragment();
  const spans: HTMLSpanElement[] = [];
  let animatedIndex = 0;

  for (const segment of segmentGraphemes(text)) {
    if (segment === "\n") {
      fragment.append(root.ownerDocument.createElement("br"));
      continue;
    }

    const span = root.ownerDocument.createElement("span");
    span.textContent = segment;
    span.style.display = "inline-block";
    span.style.opacity = "0";
    span.style.transform = `translateY(-${settings.offset}px)`;
    span.style.transitionProperty = "opacity, transform";
    span.style.transitionDuration = `${settings.duration}ms`;
    span.style.transitionTimingFunction = settings.easing;
    span.style.transitionDelay = `${animatedIndex * settings.delay}ms`;
    span.style.willChange = "opacity, transform";

    spans.push(span);
    fragment.append(span);
    animatedIndex += 1;
  }

  root.replaceChildren(fragment);
  return spans;
}

function clearTransientStyles(spans: HTMLSpanElement[]): void {
  for (const span of spans) {
    span.style.opacity = "1";
    span.style.transform = "translateY(0)";
    span.style.transitionProperty = "";
    span.style.transitionDuration = "";
    span.style.transitionTimingFunction = "";
    span.style.transitionDelay = "";
    span.style.willChange = "";
  }
}

function freezeTransientStyles(spans: HTMLSpanElement[]): void {
  for (const span of spans) {
    const computed = span.ownerDocument.defaultView?.getComputedStyle(span);
    span.style.opacity = computed?.opacity || span.style.opacity;
    span.style.transform = computed?.transform || span.style.transform;
    span.style.transitionProperty = "";
    span.style.transitionDuration = "";
    span.style.transitionTimingFunction = "";
    span.style.transitionDelay = "";
    span.style.willChange = "";
  }
}

function splitPreservingNewlines(text: string): string[] {
  return text.split(/(\n)/);
}

function assertNonNegativeFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`settings.${name} must be a non-negative finite number.`);
  }
}

function isHTMLElement(value: unknown): value is HTMLElement {
  if (!value || typeof value !== "object") {
    return false;
  }

  const root = value as { ownerDocument?: Document };
  const ElementConstructor = root.ownerDocument?.defaultView?.HTMLElement;
  return Boolean(ElementConstructor && value instanceof ElementConstructor);
}
