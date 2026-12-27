# typo-animation

Reveal text one symbol at a time, or animate only the part that changes. The browser library has no runtime dependencies. Your CSS controls the typography and dimensions.

```js
import { typoAnimation } from "typo-animation";

const root = document.querySelector("#preview");
const label = typoAnimation.create({ root }, "Score: 18");
label.setText("Score: 19"); // Only the last digit changes.
```

## Install from a GitHub release

Download [typo-animation-0.1.0.tgz](https://github.com/Thisman/typo-animation/releases/download/v0.1.0/typo-animation-0.1.0.tgz) into your project directory. Install the local archive with npm.

```sh
npm install ./typo-animation-0.1.0.tgz
```

The [release](https://github.com/Thisman/typo-animation/releases/tag/v0.1.0) also includes a ZIP of the compiled files. The GitHub workflow publishes release assets separately from the npm registry.

## Reveal a line

Add `<div id="preview"></div>` to the page. In a browser module bundled with your app, start the reveal after the element exists.

```js
import { typoAnimation } from "typo-animation";

const run = typoAnimation.show("Ready to play", {
  root: document.querySelector("#preview"),
  delay: 40,
  offset: 8,
  duration: 240
});

await run.promise;
```

`show` inserts the whole line before the first animation frame. Each symbol starts **40 ms** after the previous one, **8 px** above its final position, and settles over **240 ms**. These are the defaults. Override `easing` to change the default `cubic-bezier(0.2, 0, 0, 1)` curve.

Use `run.finish()` to reveal everything immediately, `run.cancel()` to stop the animation or `run.reset()` to replay it with a new controller. Reduced motion preferences are respected.

## Edit a live label

`create(settings, initialText)` returns an editable instance. `setText` preserves the common prefix and suffix, replacing the range between them. The library uses `Intl.Segmenter` when available to keep grapheme clusters together.

```js
label.append("!");
label.insert(0, ">");
label.remove(0, 1);
label.getText(); // "Score: 19!"
```

`label.clear()` removes the text. `label.destroy()` clears pending work and empties the element. Starting a new instance on the same element replaces its previous owner.

## Development

```sh
npm ci
npm run dev
```

Run `npm test` for the test suite or `npm run verify` for the build, tests, runtime audit and package dry run. The package includes ESM, UMD, type declarations, the README, changelog and license.

[Release workflow](.github/workflows/release.yml) creates a GitHub release for each new `package.json` version on `main`. Existing releases are skipped. For a separate npm release, inspect `npm run publish:dry` first. Maintainers can use `npm run publish:public` or the `release:patch`, `release:minor` and `release:major` scripts to bump and publish.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE)
