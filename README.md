# LessFun

LessFun is a web arcade hosted on GitHub Pages. The live site is at
https://TotallyMason.github.io/lessfun/.

The main game is "New Vespera" in `docs/city.js`.

## Project layout

- `docs/index.html`: page shell, canvas elements, and script tags.
- `docs/app.js`: app shell, version string, game loading, and shared UI code.
- `docs/city.js`: the New Vespera game. This file is large.
- `docs/style.css`: styles for the page, HUD, phone, and game UI.
- `docs/sw.js`: service worker cache name and offline cache.
- `docs/version.json`: version manifest used by the app.
- `deploy.sh`: version bump, checks, commit, push, and GitHub Pages deploy.

## Run locally

Serve the `docs` folder from the project root:

```bash
cd docs
python3 -m http.server 8261
```

Then open `http://127.0.0.1:8261/?game=18`.

## Checks

Run these after code changes:

```bash
node --check docs/city.js
node --check docs/app.js
git diff --check
```

For a wider check, run `node --check` on every file in `docs/*.js`.

## Deploy

Run deploy synchronously. Do not run it in the background:

```bash
./deploy.sh
```

The script bumps the version, checks JavaScript, writes the version manifest, busts caches, commits, pushes, enables GitHub Pages, and waits for the build. It exits when the build is done.

## Working style

- Make the smallest change that fixes the request.
- Edit existing files before creating new ones.
- Do not reformat, rename, or clean up unrelated code.
- Do not deploy unless the user asks.
- For UI or game changes, check them with headless Chrome screenshots before claiming they look right.
- Report what was checked, what failed, and what could not be checked.
- Keep the final answer short and direct.

## Headless Chrome test recipe

Chrome is installed at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
Playwright and Python are available.

Use this pattern for game checks:

1. Copy `docs` to a temp folder.
2. Serve the temp folder with `python3 -m http.server`.
3. Open `/?game=18`.
4. Hide `#authModal` and `#updateNotesPopup`.
5. Remove `.topbar-search-input` after about 1.2 seconds.
6. Call `cityStart()`.
7. Wait for `window.cityDebug().player`.
8. Set `S.started = true`, `S.godHealth = true`, `S.seed = 98765`, and `S.temp`.
9. Wait about 2.5 seconds, then take screenshots.

Game state is available through `window.cityDebug()`.

## Editing notes

- `docs/city.js` is large. Use `code_search` to find exact functions before editing.
- Use exact text replacements. Do not rewrite large parts of the file unless needed.
- Prefer focused tests over broad test suites.
- Do not claim a performance gain without a measurement.

## Git

- Check `git status` and `git diff` before finishing.
- Do not push unless the user asks or runs `./deploy.sh`.
- The deploy script commits and pushes for you.
- Do not make empty commits.

## Safety

- Stay in the project folder.
- Do not read files outside the project unless the user gives a path.
- Do not run destructive or hard-to-undo commands unless the user asks.