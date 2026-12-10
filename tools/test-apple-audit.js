// Regression checks for the Apple design/accessibility correction pass.
const fs = require('fs');
const app = fs.readFileSync('docs/app.js', 'utf8');
const css = fs.readFileSync('docs/minimal.css', 'utf8');
let pass = 0, fail = 0;
function check(ok, label) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label);
}

check(app.includes('<button type="button" class="game-card'), 'game cards are native buttons');
check(!app.includes('Math.max(0, 700 -'), 'the 700ms loader minimum is removed');
check(app.includes("el.classList.remove('is-visible');\n    el.style.display = 'none';"), 'the loader hides immediately');
check(css.includes('html.is-paper body { font-size: 16px; letter-spacing: 0; }'), 'body type and tracking are corrected');
check(css.includes('html.is-paper h3 { font-size: 18px !important;'), 'h3 is larger than body text');
check(css.includes('html.is-paper body input,') && css.includes('font-size: 16px !important;'), 'mobile inputs stay at 16px');
check(css.includes('html.is-paper .nav-btn { min-height: 44px;'), 'navigation has a 44px target');
check(css.includes('html.is-paper .social-tab { min-height: 44px;'), 'social tabs have a 44px target');
check(css.includes('html.is-paper .cookie-actions button { min-height: 44px; font-size: 14px !important; }'), 'cookie actions are readable and touchable');
check(css.includes('--m-control-line: #76767c'), 'interactive borders meet the stronger contrast token');
check(css.includes('html.is-paper .reply-time,') && css.includes('color: var(--m-ink-2) !important;'), 'low-alpha secondary text is replaced');
check(css.includes('html.is-paper .view { padding-top: 0 !important; animation: none !important; }'), 'view spacing and entrance motion are corrected');
check(css.includes('html.is-paper .game-card {') && css.includes('animation: none !important;'), 'game cards render without a delayed entrance');
check(css.includes('height: auto !important;') && css.includes('max-height: calc(100dvh - 32px) !important;'), 'compact dialogs size to their content');
check(app.includes("modal.setAttribute('aria-modal', 'true')") && app.includes('new MutationObserver'), 'dialogs get semantics and visibility tracking');
check(app.includes('setPointerCapture') && app.includes('Critically damped') || app.includes('Analytic critical spring'), 'the sheet has interruptible gesture/spring handling');
check(app.includes('auditSheet.timer = setTimeout(finish, 500)'), 'sheet completion is bounded on slow devices');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
