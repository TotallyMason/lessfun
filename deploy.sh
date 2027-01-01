#!/usr/bin/env bash
#
# Publish LessFun to GitHub Pages.
#
# Usage:
#   ./deploy.sh [repo-name] [commit-message]
#
# Requires the GitHub CLI and a one-time `gh auth login`.

set -euo pipefail

REPO_NAME="${1:-lessfun}"
COMMIT_MSG="${2:-Deploy LessFun web arcade}"
BRANCH="main"
ROOT="$(cd "$(dirname "$0")" && pwd)"

cd "$ROOT"

step() {
  printf '\n==> %s\n' "$1"
}

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is required. Install it with: brew install gh" >&2
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "GitHub CLI is not authenticated. Run: gh auth login" >&2
  exit 1
fi

if [ ! -f docs/index.html ]; then
  echo "docs/index.html is missing — run this script from the project root." >&2
  exit 1
fi

step "Environment"
printf '  node: %s\n' "$(node --version)"
printf '  gh:   %s\n' "$(gh --version | head -1)"
printf '  branch: %s\n' "$(git branch --show-current 2>/dev/null || echo detached)"
printf '  remote: %s\n' "$(git remote get-url origin 2>/dev/null || echo '(none)')"
printf '  changes: %s file(s)\n' "$(git status --porcelain | wc -l | tr -d ' ')"
printf '  untracked: %s\n' "$(git ls-files --others --exclude-standard | wc -l | tr -d ' ')"
printf '  js files: %s (%s bytes)\n' "$(ls docs/*.js | wc -l | tr -d ' ')" "$(cat docs/*.js | wc -c | tr -d ' ')"
printf '  recent:\n'
git log --oneline -3 2>/dev/null | sed 's/^/    /' || true

step "Bumping version"
python3 - <<'PY'
import re
p = 'docs/app.js'
s = open(p, encoding='utf-8').read()
m = re.search(r'const APP_VERSION = "(.*?)(\d+)";', s)
if not m:
    raise SystemExit('APP_VERSION not found')
prefix = m.group(1)
num = int(m.group(2))
new_version = prefix + str(num + 1).zfill(len(m.group(2)))
s = re.sub(r'const APP_VERSION = "[^"]+";', 'const APP_VERSION = "' + new_version + '";', s)
open(p, 'w', encoding='utf-8').write(s)
print('  ' + new_version)
PY

step "Updating Strada bundle hash and token"
python3 - <<'PY'
import glob, hashlib, os, re

bundles = sorted(glob.glob('docs/strada/assets/index-*.js'))
if len(bundles) != 1:
    raise SystemExit(f'Expected one Strada bundle, found {len(bundles)}: {bundles}')
old_path = bundles[0]
old_name = os.path.basename(old_path)
digest = hashlib.sha256(open(old_path, 'rb').read()).hexdigest()
new_name = 'index-' + digest[:8] + '.js'
changed = False
if new_name != old_name:
    os.replace(old_path, os.path.join(os.path.dirname(old_path), new_name))
    changed = True
    print(f'  bundle: {old_name} -> {new_name}')
else:
    print(f'  bundle: {new_name} (unchanged)')
print('  sha256: ' + digest)

html_path = 'docs/strada/index.html'
html = open(html_path, encoding='utf-8').read()
new_html, count = re.subn(r'assets/index-[A-Za-z0-9_-]+\.js', 'assets/' + new_name, html)
if count == 0:
    raise SystemExit('Strada bundle reference not found in docs/strada/index.html')
if new_html != html:
    open(html_path, 'w', encoding='utf-8').write(new_html)
    changed = True
    print('  index: updated bundle reference')

app_path = 'docs/app.js'
app = open(app_path, encoding='utf-8').read()
token_match = re.search(r'strada/index\.html\?v=([A-Za-z0-9]+)', app)
if not token_match:
    raise SystemExit('Strada iframe token not found in docs/app.js')
old_token = token_match.group(1)
if changed:
    pm = re.match(r'^(.*?)([a-z]+)$', old_token)
    if pm:
        prefix, letters = pm.group(1), list(pm.group(2))
        i = len(letters) - 1
        while i >= 0 and letters[i] == 'z':
            letters[i] = 'a'
            i -= 1
        if i >= 0:
            letters[i] = chr(ord(letters[i]) + 1)
        else:
            letters.insert(0, 'a')
        new_token = prefix + ''.join(letters)
    else:
        new_token = old_token + 'a'
    app = re.sub(r'(strada/index\.html\?v=)[A-Za-z0-9]+', lambda m: m.group(1) + new_token, app)
    open(app_path, 'w', encoding='utf-8').write(app)
    print(f'  token: {old_token} -> {new_token}')
else:
    print(f'  token: {old_token} (unchanged)')
PY

step "Syntax checking JavaScript"
node --check docs/app.js && echo OK
printf '  js file count: %s\n' "$(ls docs/*.js | wc -l | tr -d ' ')"
# check the files edited in this deploy first
for f in $(git status --porcelain | awk '{print $NF}' | grep '\.js$'); do
  if [ -f "$f" ]; then node --check "$f" || { echo "Syntax error in $f" >&2; exit 1; }; fi
done
echo "  edited JS files checked"
for f in docs/*.js; do
  node --check "$f" || { echo "Syntax error in $f" >&2; exit 1; }
done
echo "  all JS files passed"

step "Preparing the local repository"
if [ ! -d .git ]; then
  git init >/dev/null
  git symbolic-ref HEAD "refs/heads/$BRANCH"
fi

if ! git config user.name >/dev/null 2>&1; then
  git config user.name "$(gh api user --jq .login)"
fi

if ! git config user.email >/dev/null 2>&1; then
  git config user.email "$(gh api user --jq '.email // (.login + "@users.noreply.github.com")')"
fi

step "Writing update manifest"
python3 - <<'PY'
import json, re, datetime, os
app = open('docs/app.js', encoding='utf-8').read()
version = re.search(r'const APP_VERSION = "([^"]+)";', app).group(1)
previous = {}
if os.path.exists('docs/version.json'):
    try:
        with open('docs/version.json', encoding='utf-8') as f:
            previous = json.load(f) or {}
    except Exception:
        previous = {}
manifest = {
    'version': version,
    'shutdown': bool(previous.get('shutdown', False)),
    'message': previous.get('message', ''),
    'updated_at': datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')
}
with open('docs/version.json', 'w', encoding='utf-8') as f:
    json.dump(manifest, f, indent=2)
    f.write('\n')
print('  ' + version + (' · SHUTDOWN' if manifest['shutdown'] else ''))
PY

step "Busting caches from APP_VERSION"
python3 - <<'PY'
import re
app = open('docs/app.js', encoding='utf-8').read()
version = re.search(r'const APP_VERSION = "([^"]+)";', app).group(1)
token = re.sub(r'[^A-Za-z0-9._-]+', '-', version).strip('-')
# Cache-bust query on the app.js script/preload tags in index.html
p = 'docs/index.html'
s = open(p, encoding='utf-8').read()
s = re.sub(r"app\.js\?v=[^\"']*", "app.js?v=" + token, s)
s = re.sub(r"style\.css\?v=[^\"']*", "style.css?v=" + token, s)
s = re.sub(r"minimal\.css\?v=[^\"']*", "minimal.css?v=" + token, s)
# Bust every .js?v=... in script src tags (except changelog <code> text)
import re as _re
s = _re.sub(r'(<script[^>]*src=")([^"]+\.js)\?v=[^"]+("[^>]*>)', lambda m: m.group(1) + m.group(2) + '?v=' + token + m.group(3), s)
open(p, 'w', encoding='utf-8').write(s)
# Bust every loadScriptOnce('...js?v=...') and drawguess.js inside app.js
p2 = 'docs/app.js'
s2 = open(p2, encoding='utf-8').read()
s2 = _re.sub(r"(loadScriptOnce\(')([^']+\.js)\?v=[^']+(')", lambda m: m.group(1) + m.group(2) + '?v=' + token + m.group(3), s2)
open(p2, 'w', encoding='utf-8').write(s2)
# Service-worker cache name
p3 = 'docs/sw.js'
s3 = open(p3, encoding='utf-8').read()
s3 = re.sub(r"var CACHE_NAME = '[^']*';", "var CACHE_NAME = 'lessfun-static-" + token + "';", s3)
open(p3, 'w', encoding='utf-8').write(s3)
print('  token: ' + token)
PY

git add -A
if git diff --cached --quiet; then
  echo "No file changes to commit."
else
  echo "  Changed files:"
  git diff --cached --name-status | sed 's/^/    /'
  git commit -m "$COMMIT_MSG"
  echo "  Commit: $(git rev-parse --short HEAD)"
echo "  Message: $COMMIT_MSG"
echo "  Stats: $(git show --stat --oneline HEAD | tail -1)"
fi

git branch -M "$BRANCH"

OWNER="$(gh api user --jq .login)"
FULL_NAME="$OWNER/$REPO_NAME"

step "Pushing to GitHub"
if ! gh repo view "$FULL_NAME" >/dev/null 2>&1; then
  gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
else
  if ! git remote get-url origin >/dev/null 2>&1; then
    git remote add origin "https://github.com/$FULL_NAME.git"
  fi
  git push -u origin "$BRANCH"
  echo "  Pushed $(git rev-parse --short HEAD) to origin/$BRANCH"
  echo "  Remote: $(git remote get-url origin)"
fi

step "Enabling GitHub Pages (main /docs)"
if gh api "repos/$FULL_NAME/pages" >/dev/null 2>&1; then
  gh api -X PUT "repos/$FULL_NAME/pages" \
    -f "source[branch]=$BRANCH" \
    -f "source[path]=/docs" >/dev/null
else
  gh api -X POST "repos/$FULL_NAME/pages" \
    -f "source[branch]=$BRANCH" \
    -f "source[path]=/docs" >/dev/null
fi

step "Waiting for build"
deploy_start=$(date +%s)
build_start=$(date +%s)
build_deadline=$(( build_start + 300 ))
while true; do
  status="$(gh api "repos/$FULL_NAME/pages" --jq .status 2>/dev/null || echo unknown)"
  printf '  status: %s  (elapsed %ss)\n' "$status" "$(( $(date +%s) - build_start ))"
  if [ "$status" = "built" ]; then break; fi
  if [ "$(date +%s)" -ge "$build_deadline" ]; then
    echo "Timed out waiting for build after 300s." >&2
    exit 1
  fi
  sleep 1
done

printf '\nDone. Site is live:\n'
printf '  https://%s.github.io/%s/\n' "$OWNER" "$REPO_NAME"
printf '  Commit: %s\n' "$(git rev-parse --short HEAD)"
printf '  Pages status: built\n'
printf '  Total deploy time: %ss\n' "$(( $(date +%s) - deploy_start ))"
printf '  Version: %s\n' "$(grep -o 'const APP_VERSION = "[^"]*"' docs/app.js | head -1)"
