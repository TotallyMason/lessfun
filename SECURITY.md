# Security Policy

## Supported Versions
Only the latest deployed version on GitHub Pages receives security updates.

| Version | Supported |
| ------- | --------- |
| Latest  | ✅        |
| Older   | ❌        |

## Reporting a Vulnerability
**Do not file a public issue.**

Email: **security@totallymason.dev** (or DM @TotallyMason on GitHub)

Include:
- Description of the vulnerability
- Steps to reproduce
- Impact assessment
- Suggested fix (if any)

We aim to acknowledge within 48 hours and patch within 7 days for critical issues.

## Scope
- Client-side XSS / injection in game code
- Supabase RLS policy bypass
- Wallet/economy manipulation
- Auth/session handling
- Realtime channel abuse

Out of scope: browser/engine vulnerabilities, third-party CDN compromises.

## Disclosure
Coordinated disclosure preferred. Public disclosure after fix is deployed.
