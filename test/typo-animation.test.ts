import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create, show } from "../src";
import { segmentGraphemes } from "../src/render";

function flushAnimationFrames(): void {
  vi.advanceTimersByTime(32);
}

describe("typoAnimation.show", () => {
  let root: HTMLElement;
  let originalMatchMedia: typeof globalThis.matchMedia | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement("div");
    document.body.append(root);
    originalMatchMedia = globalThis.matchMedia;
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({
        matches: false,
        media: "(prefers-reduced-motion: reduce)",
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
      })
    );
  });

  afterEach(() => {
    root.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();

    if (originalMatchMedia) {
      globalThis.matchMedia = originalMatchMedia;
    }
  });

  it("inserts all grapheme spans before the first frame", () => {
    show("ab", { root });

    const spans = root.querySelectorAll("span");
    expect(spans).toHaveLength(2);
    expect(root.textContent).toBe("ab");
    expect(spans[0]?.style.opacity).toBe("0");
    expect(spans[0]?.style.transform).toBe("translateY(-8px)");
  });

  it("applies delay, offset, duration, and easing", () => {
    show("abc", {
      root,
      delay: 25,
      offset: 12,
      duration: 300,
      easing: "linear"
    });

    const spans = Array.from(root.querySelectorAll("span"));
    expect(spans[0]?.style.transitionDuration).toBe("300ms");
    expect(spans[0]?.style.transitionTimingFunction).toBe("linear");
    expect(spans[0]?.style.transform).toBe("translateY(-12px)");
    expect(spans.map((span) => span.style.transitionDelay)).toEqual([
      "0ms",
      "25ms",
      "50ms"
    ]);
  });

  it("starts the reveal in a batch on animation frames", () => {
    show("ab", { root });

    const spans = root.querySelectorAll("span");
    expect(spans[0]?.style.opacity).toBe("0");

    flushAnimationFrames();

    expect(spans[0]?.style.opacity).toBe("1");
    expect(spans[1]?.style.transform).toBe("translateY(0)");
  });

  it("settles after the last delayed symbol finishes", async () => {
    const controller = show("abc", { root, delay: 10, duration: 50 });
    const resolved = vi.fn();
    controller.promise.then(resolved);

    flushAnimationFrames();
    vi.advanceTimersByTime(69);
    await Promise.resolve();
    expect(resolved).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await Promise.resolve();
    expect(resolved).toHaveBeenCalledTimes(1);
  });

  it("replaces the previous animation in the same root", async () => {
    const first = show("first", { root, delay: 20, duration: 100 });
    const firstResolved = vi.fn();
    first.promise.then(firstResolved);

    const second = show("second", { root });

    await Promise.resolve();
    expect(root.textContent).toBe("second");
    expect(firstResolved).toHaveBeenCalledTimes(1);
    expect(second).not.toBe(first);
  });

  it("finish reveals text immediately and resolves", async () => {
    const controller = show("done", { root });
    controller.finish();
    await Promise.resolve();

    const spans = Array.from(root.querySelectorAll("span"));
    expect(spans.every((span) => span.style.opacity === "1")).toBe(true);
    expect(spans.every((span) => span.style.transitionProperty === "")).toBe(true);
    await expect(controller.promise).resolves.toBeUndefined();
  });

  it("cancel resolves without starting future animation", async () => {
    const controller = show("stop", { root });
    controller.cancel();
    flushAnimationFrames();
    await Promise.resolve();

    const spans = Array.from(root.querySelectorAll("span"));
    expect(spans.every((span) => span.style.opacity === "0")).toBe(true);
    expect(spans.every((span) => span.style.transitionProperty === "")).toBe(true);
    await expect(controller.promise).resolves.toBeUndefined();
  });

  it("reset starts the same text again", () => {
    const controller = show("again", { root, offset: 14 });
    controller.finish();

    const next = controller.reset();

    expect(next).not.toBe(controller);
    expect(root.textContent).toBe("again");
    expect(root.querySelector("span")?.style.transform).toBe("translateY(-14px)");
  });

  it("empty text clears the container and resolves", async () => {
    root.textContent = "old";
    const controller = show("", { root });

    expect(root.textContent).toBe("");
    await expect(controller.promise).resolves.toBeUndefined();
  });

  it("renders newlines without animating them", () => {
    show("a\nb", { root });

    expect(root.querySelectorAll("span")).toHaveLength(2);
    expect(root.querySelectorAll("br")).toHaveLength(1);
  });

  it("uses Intl.Segmenter graphemes", () => {
    expect(segmentGraphemes("👨‍👩‍👧‍👦é")).toHaveLength(2);
  });

  it("falls back to Array.from when Intl.Segmenter is unavailable", () => {
    const originalSegmenter = Intl.Segmenter;
    Reflect.deleteProperty(Intl, "Segmenter");

    expect(segmentGraphemes("ab")).toEqual(["a", "b"]);

    Intl.Segmenter = originalSegmenter;
  });

  it("respects reduced motion", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({
        matches: true,
        media: "(prefers-reduced-motion: reduce)",
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
      })
    );

    show("a\nb", { root });

    expect(root.querySelector("span")).toBeNull();
    expect(root.querySelectorAll("br")).toHaveLength(1);
    expect(root.textContent).toBe("ab");
  });

  it("throws for invalid settings", () => {
    expect(() => show("x", { root, delay: -1 })).toThrow(RangeError);
    expect(() => show("x", { root, offset: Number.POSITIVE_INFINITY })).toThrow(
      RangeError
    );
    expect(() =>
      show("x", { root: document.createTextNode("x") as unknown as HTMLElement })
    ).toThrow(TypeError);
  });
});

describe("typoAnimation.create", () => {
  let root: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({
        matches: false,
        media: "(prefers-reduced-motion: reduce)",
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
      })
    );
  });

  afterEach(() => {
    root.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("appends only new symbols without rebuilding existing nodes", () => {
    const text = create({ root, delay: 5, duration: 20 });

    text.setText("ab");
    flushAnimationFrames();
    vi.advanceTimersByTime(25);

    const firstA = root.querySelector("span");
    expect(firstA?.textContent).toBe("a");
    expect(firstA?.style.transitionProperty).toBe("");

    text.setText("abc");

    const spans = Array.from(root.querySelectorAll("span"));
    expect(spans).toHaveLength(3);
    expect(spans[0]).toBe(firstA);
    expect(spans[0]?.style.transitionProperty).toBe("");
    expect(spans[2]?.textContent).toBe("c");
    expect(spans[2]?.style.opacity).toBe("0");
  });

  it("removes a symbol in the middle with reverse animation", () => {
    const text = create({ root, duration: 30, offset: 10 });

    text.setText("abc");
    flushAnimationFrames();
    vi.advanceTimersByTime(30);

    text.setText("ac");
    const spans = Array.from(root.querySelectorAll("span"));
    const removed = spans[1];

    expect(text.getText()).toBe("ac");
    expect(root.textContent).toBe("abc");

    flushAnimationFrames();

    expect(removed?.style.opacity).toBe("0");
    expect(removed?.style.transform).toBe("translateY(-10px)");

    vi.advanceTimersByTime(30);

    expect(root.textContent).toBe("ac");
    expect(root.querySelectorAll("span")).toHaveLength(2);
  });

  it("supports append, insert, remove, and clear", () => {
    const text = create({ root, duration: 0 });

    text.append("ac");
    text.insert(1, "b");
    expect(text.getText()).toBe("abc");
    expect(root.textContent).toBe("abc");

    text.remove(1);
    vi.advanceTimersByTime(32);
    expect(text.getText()).toBe("ac");

    text.clear();
    vi.advanceTimersByTime(32);
    expect(text.getText()).toBe("");
  });

  it("uses grapheme indexes for insert and remove", () => {
    const text = create({ root, duration: 0 });

    text.setText("a👨‍👩‍👧‍👦c");
    text.insert(2, "b");
    expect(text.getText()).toBe("a👨‍👩‍👧‍👦bc");

    text.remove(1);
    expect(text.getText()).toBe("abc");
  });

  it("destroy cancels pending work and clears the root", () => {
    const text = create({ root, delay: 20, duration: 100 });

    text.setText("abc");
    text.destroy();
    flushAnimationFrames();
    vi.advanceTimersByTime(200);

    expect(text.getText()).toBe("");
    expect(root.textContent).toBe("");
  });
});
