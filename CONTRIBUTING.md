# Contributing to Linework

Thanks for helping. Linework turns sketches, photos and 3D models into patent-style drawings, all inside the browser. Changes that keep drawings clean, files private and the PDF true to the filing rules are the easiest to accept.

## Before you start

- **Bugs:** open an issue with the "Something's broken" form. Say what you did, what you expected and what you saw.
- **Ideas:** open an issue with the "Idea" form before writing code, so we can agree on the shape first.
- **Small fixes** (typos, docs, a clear bug) can go straight to a pull request.

## Working on the code

You need [Node.js](https://nodejs.org) 22 or newer. There's nothing to install.

```bash
npm run dev     # open http://localhost:4321
npm test        # run the tests
```

How it fits together:

| Path | What it does |
| --- | --- |
| `app/lib/stl.js` | Reads STL 3D files, binary or text. |
| `app/lib/views.js` | Draws a 3D model from any side as clean lines, with hidden lines removed. |
| `app/lib/lineart.js` | Turns a sketch or photo into black-and-white line art. |
| `app/lib/sheet.js` | Page sizes, filing margins, figure layout, numerals and lead lines. |
| `app/lib/pdf.js` | Writes the PDF: lines, text and line art, with no other library. |
| `app/lib/svg.js` | Draws a sheet as SVG for the screen and for export. |
| `app/app.js` | The screens: sheets, numerals, settings and export. |
| `app/index.html` | The app page. Open it straight from GitHub Pages or any static host. |
| `app/app.css` | All styling, with the brand colours as CSS variables at the top. |
| `app/examples/` | The example mug model used by "Try the example". |
| `scripts/serve.mjs` | A tiny local server for `npm run dev`. No dependencies. |
| `test/` | Tests using Node's built-in test runner. |

## Guidelines

- **No build step and no runtime dependencies.** The `app/` folder is the whole app and must work when copied to any static host.
- **Private by design.** Inventions are confidential. Nothing a person opens or types may leave their browser. No analytics, no fonts or scripts from other sites.
- **Logic lives in `app/lib/`** as plain functions with no DOM access, so it can be tested in Node.
- **The screen and the PDF draw from the same sheet description** (`app/lib/sheet.js`), so what you see is what you file.
- **Accessible by default.** Everything works with a keyboard, controls have labels, and text keeps at least 4.5:1 contrast.
- **Plain language.** Messages and docs are read by people who aren't developers. Say what to do, not what went wrong inside.
- Add or update tests with your change, and run `npm test` before opening a pull request.

## Pull requests

Keep each one to a single change, describe what someone would see before and after, and add a screenshot for anything visual.

By contributing, you agree that your contribution is licensed under the [MIT licence](LICENSE).

## Be kind

Assume good intent, keep feedback about the work, and help newcomers. Harassment of any kind isn't welcome here.
