import {
  createIncrementalText,
  createAnimationRun,
  normalizeSettings,
  renderStaticText,
  shouldReduceMotion
} from "./render";

export interface TypoAnimationSettings {
  root: HTMLElement;
  delay?: number;
  offset?: number;
  duration?: number;
  easing?: string;
}

export interface TypoAnimationController {
  promise: Promise<void>;
  cancel(): void;
  finish(): void;
  reset(): TypoAnimationController;
}

export interface TypoAnimationInstance {
  readonly root: HTMLElement;
  getText(): string;
  setText(text: string): void;
  append(text: string): void;
  insert(index: number, text: string): void;
  remove(index: number, count?: number): void;
  clear(): void;
  destroy(): void;
}

type InternalController = TypoAnimationController & {
  isSettled(): boolean;
};

type RootOwner = {
  cancel(): void;
};

const activeRuns = new WeakMap<HTMLElement, RootOwner>();

export function show(text: string, settings: TypoAnimationSettings): TypoAnimationController {
  const normalized = normalizeSettings(settings);
  const previous = activeRuns.get(normalized.root);
  previous?.cancel();

  if (text.length === 0) {
    normalized.root.textContent = "";
    const controller = createResolvedController(text, settings);
    activeRuns.set(normalized.root, controller);
    return controller;
  }

  if (shouldReduceMotion()) {
    renderStaticText(normalized.root, text);
    const controller = createResolvedController(text, settings);
    activeRuns.set(normalized.root, controller);
    return controller;
  }

  const run = createAnimationRun(
    normalized.root,
    text,
    normalized,
    () => {
      if (activeRuns.get(normalized.root) === run) {
        activeRuns.delete(normalized.root);
      }
    },
    () => show(text, settings)
  );

  activeRuns.set(normalized.root, run);
  return run;
}

export function create(
  settings: TypoAnimationSettings,
  initialText = ""
): TypoAnimationInstance {
  const normalized = normalizeSettings(settings);
  const previous = activeRuns.get(normalized.root);
  previous?.cancel();

  const instance = createIncrementalText(normalized.root, normalized, () => {
    if (activeRuns.get(normalized.root) === owner) {
      activeRuns.delete(normalized.root);
    }
  });
  const owner = {
    cancel() {
      instance.destroy();
    }
  };

  activeRuns.set(normalized.root, owner);

  if (initialText.length > 0) {
    instance.setText(initialText);
  }

  return instance;
}

function createResolvedController(
  text: string,
  settings: TypoAnimationSettings
): InternalController {
  const promise = Promise.resolve();

  return {
    promise,
    cancel() {},
    finish() {},
    reset() {
      return show(text, settings);
    },
    isSettled() {
      return true;
    }
  };
}

export const typoAnimation = {
  create,
  show
};
