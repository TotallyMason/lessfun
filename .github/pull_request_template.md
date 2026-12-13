## Description
<!-- What does this PR do? Link issue if applicable. -->

## Type of change
- [ ] Bug fix
- [ ] New feature
- [ ] Refactor / cleanup
- [ ] Docs / config
- [ ] CI / infra

## Testing checklist
- [ ] Runs locally (`python3 -m http.server` in `docs/` or open `index.html`)
- [ ] No console errors in Chrome DevTools (F12)
- [ ] Works on mobile viewport (DevTools device toolbar)
- [ ] No regression in existing games (quick smoke: Redline GT, Skyward, Card Packs, Draw & Guess)
- [ ] Settings persist (graphics, audio, gameplay)
- [ ] Wallet/Coins sync if signed in (test guest + signed-in)

## Version bump
- [ ] `APP_VERSION` in `docs/app.js` updated (semver: `Major.Minor.Patch.Build`)
- [ ] `docs/version.json` will be auto-synced by deploy workflow

## Screenshots / video (if UI change)

## Breaking changes?
<!-- Any migration needed? Supabase RPC/schema changes? -->

## Checklist
- [ ] Code follows existing style (vanilla JS, no frameworks, minimal diffs)
- [ ] No `console.log` left in production code
- [ ] No new dependencies without discussion
- [ ] Mobile touch targets ≥ 44px (Apple HIG)
