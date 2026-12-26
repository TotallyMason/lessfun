# LessFun

LessFun is a free web arcade hosted on GitHub Pages. The live site is at
https://TotallyMason.github.io/lessfun/.

The main game is "New Vespera" in `docs/city.js`. It is a top-down city
game with a phone, vending machines, stalls, cars, buildings, and short
player animations.

## Project layout

These files are in the root of the project:

- `docs/index.html`: page shell, canvas elements, and script tags.
- `docs/app.js`: app shell, version string, game loading, and shared UI code.
- `docs/city.js`: the New Vespera game. This file is large.
- `docs/style.css`: styles for the page, HUD, phone UI, and game UI.
- `docs/vercel.json`: Vercel rewrite config for SPA-style routing.
- `docs/sw.js`: service worker cache name and offline cache.
- `docs/version.json`: version manifest used by the app.
- `deploy.sh`: version bump, checks, commit, push, and GitHub Pages deploy.
- `README.md`: this file.
- `.gitignore`: ignores local temp dumps and the `docs/dumps` folder.

## Game state you can read in the browser

Open the game and open the browser console. These helpers describe the
current game state:

- `cityDebug()`: returns the game state object `S` and helper functions.
- `cityStart()`: starts the city game.
- `cityTogglePhone()`: opens or closes the phone.
- `cityPhoneSetApp(name)`: switches the phone app. Use `"home"` to go to
  the home screen.
- `cityPhonePowerToggle()`: toggles the phone on and off.

The phone app names include `home`, `taxi`, `shop`, `note`, `text`, and
`games`.

## Run locally

Serve the `docs` folder from the project root:

```bash
cd docs
python3 -m http.server 8261
```

Then open `http://127.0.0.1:8261/?game=18`.

This is the fastest way to check a change before you deploy it.

## What the game looks like

The game uses canvas for the city and HUD. The phone UI is HTML on top of
the canvas. Most recent animation work happens in `docs/city.js`.

The game loop runs the city update and the animation update each frame. UI
states query the game state object `S` every frame, so HUD, phone, and
toast animations stay in sync with the game.

## Checks

Run these after code changes:

```bash
node --check docs/city.js
node --check docs/app.js
git diff --check
```

For a wider check, run `node --check` on every file in `docs/*.js`:

```bash
for f in docs/*.js; do node --check "$f" || break; done
```

## Headless Chrome test recipe

Chrome is installed at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
Playwright and Python are available.

Use this pattern for game checks:

1. Copy `docs` to a temp folder.
2. Serve the temp folder with `python3 -m http.server`.
3. Open `/?game=18`.
4. Hide `#authModal` and `#updateNotesPopup`.
5. Remove `.topbar-search-input` after about 1.2 seconds.
6. Call `cityStart()`.
7. Wait for `window.cityDebug().player`.
8. Set `S.started = true`, `S.godHealth = true`, `S.seed = 98765`, and
   `S.temp`.
9. Wait about 2.5 seconds, then inspect the state or take screenshots.

Game state is available through `window.cityDebug()`.

A cheaper state check can read only the values you need:

```javascript
(() => {
  var d = cityDebug();
  return { player: !!d.player, phone: !!d.phone, app: d.phoneApp };
})()
```

## Testing animations

Animations run through `S.anim` and the render path in `docs/city.js`.
When you test an animation, check these things:

- The animation starts with the right type and fields.
- The animation finishes and clears `S.anim`.
- The scene or phone state changes at the right moment.
- No leftover transforms, opacity, or `getAnimations()` entries remain
  after the animation ends.
- The page does not log errors during the test.

For entry and exit animations, clear the world first so vending machines,
stalls, and pedestrians do not intercept input:

```javascript
S.peds = [];
S.props = [];
```

Use `pg.keyboard.press("e")` in Playwright to send the Enter key. A plain
`window.dispatchEvent` on the window object does not reach the document-level
listener.

For building entry tests, pick an ENTERABLE building kind such as `tailor`
through `cityDebug().buildings`.

## Edit rules

- Edit only the files needed for the request.
- Make the smallest change that fixes the request.
- Do not reformat, rename variables, add comments, or clean up unrelated
  code outside the target function or lines.
- Read the exact text you want to replace first.
- Replace exact blocks, not whole files, unless the file really needs it.
- Prefer focused tests over broad test suites.
- Do not claim a performance gain without a measurement.
- Do not claim a UI change looks right unless you checked it.

## Deployment

Deploy only when the user asks. Deploy synchronously, not in the background:

```bash
./deploy.sh
```

Do not run it with `BACKGROUND` and do not detach it.

The script does these steps:

1. Bumps the version in `version.json`.
2. Runs JavaScript syntax checks on the game and app files.
3. Writes the version manifest.
4. Busted browser caches by changing the service worker cache name.
5. Commits the change.
6. Pushes to GitHub.
7. Enables GitHub Pages if needed.
8. Waits for the Pages build to finish.

It exits when the build is done. The live site is at
https://TotallyMason.github.io/lessfun/.

Speed up the version bump by editing `docs/version.json` directly for local
checks. Do not commit a manual version bump unless the deploy script would
have written it.

## Known working states

Recent deployed animation work includes:

- New Year event rebrand.
- Status-bar clock aligned with the dynamic island using `margin-top: 4px`
  in `docs/style.css`.
- AOD lock and unlock fixes.
- Battery-pack stall purchase animation.
- Upgraded car-steal animation.
- Upgraded get-out-of-car animation.
- Vending-machine drink animation.
- Phone app zoom open and close animation.
- Building entry door and fade animation.

The deploy script writes the current version to `docs/version.json`, so the
version file can change after a deploy.

## Git rules

- Check `git status` and `git diff` before finishing.
- Do not push unless the user asks or you run `./deploy.sh`.
- The deploy script commits and pushes for you.
- Do not make empty commits.
- Do not force-push unless the user asks.

## Style

- Write brief answers in simple English.
- Use short sentences, common words, and the active voice.
- State one idea per sentence.
- Report what you changed, what you checked, and what you could not check.
- When a change is not deployed, say so.

## Safety

- Stay in the project folder.
- Do not read files outside the project unless the user gives a path.
- Do not run destructive or hard-to-undo commands unless the user asks.
- Keep credentials and keys out of commits and out of the chat.
