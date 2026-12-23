// GENERATED FILE: do not hand-edit. Regenerate with: npm run generate:break-it
// Copied from GUARDRAILS in scripts/harness-status.mjs; breakIt.test.ts fails on drift.
export const LINE_RULES = [
  {
    id: "viewport-no-zoom",
    label: "Accessible viewport (no user-scalable=no / maximum-scale)",
    why: "Disabling zoom fails @axe-core WCAG 1.4.4. Use width=device-width, initial-scale=1.0, viewport-fit=cover.",
    exts: [".html"],
    test: (line) => /user-scalable\s*=\s*no/i.test(line) || /maximum-scale\s*=\s*(1(\.0)?)\b/i.test(line),
  },
  {
    id: "explicit-any",
    label: "No explicit `any` in application source",
    why: "The harness enforces @typescript-eslint/no-explicit-any. Define explicit interfaces instead.",
    exts: [".ts",".tsx"],
    test: (line) => /\bas any\b/.test(line) || /:\s*any(\[\])?(\s|;|,|\)|>|=|$)/.test(line),
  },
  {
    id: "root-service-worker",
    label: "Subpath-safe service worker registration (no absolute /sw.js)",
    why: "Root-absolute /sw.js 404s under GitHub Pages subpaths. Derive the path from window.location.pathname.",
    exts: [".html",".ts",".tsx",".js"],
    test: (line) => /register\(\s*['"`]\/[^'"`]*sw\.js/i.test(line),
  },
  {
    id: "pbkdf2-salt-buffer",
    label: "WebCrypto PBKDF2 salt normalization (no salt*.buffer)",
    why: "Passing saltBytes.buffer to deriveKey throws in Node 20 WebCrypto. Pass new Uint8Array(saltBytes) as BufferSource.",
    exts: [".ts",".tsx",".js"],
    test: (line) => /salt[A-Za-z0-9_]*\.buffer\b/.test(line),
  },
  {
    id: "responsive-grid",
    label: "Responsive grids (no fixed multi-column inline grids / oversized minmax)",
    why: "Fixed multi-track inline grids do not collapse and minmax() mins >= 300px overflow phones. Use repeat(auto-fit, minmax(min(BASIS, 100%), 1fr)) or a media query.",
    exts: [".ts",".tsx",".css"],
    test: (line) => {
      // (a) Inline fixed multi-track grid: media queries cannot override inline
      // styles, so `gridTemplateColumns: '1fr 1fr'` (or '1fr 2fr', '200px 1fr', …)
      // never collapses on phones. A responsive value uses repeat/auto-fit/minmax.
      const m = line.match(/gridTemplateColumns:\s*['"`]([^'"`]+)['"`]/);
      if (m && /\S\s+\S/.test(m[1]) && !/repeat|auto-fit|auto-fill|minmax|min\(/.test(m[1])) return true;
      // (b) Fixed grid track basis >= 300px overflows narrow viewports. Wrap it as
      // minmax(min(<basis>px, 100%), 1fr) so the track never exceeds the container.
      if (/minmax\(\s*([3-9]\d\d|\d{4,})px/.test(line)) return true;
      return false;
    },
  },
  {
    id: "capacitor-absolute-base",
    label: "WebView-safe bundler base (no hardcoded deploy subpath in a Capacitor app)",
    why: "Capacitor serves the bundle from https://localhost/ in the Android WebView, so a hardcoded '/<repo>/<app>/' base makes every asset URL 404 and the app boots to a white screen. Use a relative base ('./'), which resolves under both the Pages subpath and the WebView origin.",
    exts: [".ts",".js",".mjs"],
    test: (line) => /\b(base|basePath):\s*.*['"`]\/[A-Za-z0-9._-]+/.test(line),
  },
  {
    id: "no-op-assertion",
    label: "Assertions that can actually fail (no bare expect(), no self-satisfying type check)",
    why: "A test that cannot fail is not weak coverage — it is a false statement about what is covered, and it displaces the real test nobody now thinks to write. Chain a matcher onto every expect(), and assert behaviour rather than annotating a type against itself.",
    exts: [".ts",".tsx"],
    test: (line) => {
      // (a) An `expect(x)` with no matcher chained onto it evaluates x and
      // asserts nothing. Three things keep legitimate code out of scope:
      // the `).`-anywhere exclusion (a matcher on this line), requiring the
      // call to *close* here (so a wrapped `expect(` whose matcher is below is
      // untouched), and requiring a terminating `;` — because the other way to
      // wrap a chain puts the matcher on the NEXT line:
      //     expect(Schema.parse(x))
      //       .toEqual(y);
      // That first line closes the call and is a complete statement by shape,
      // so only the absent semicolon distinguishes it from the real defect.
      // Cost of the semicolon requirement: a genuinely bare `expect(x)` written
      // without one is missed. Accepted deliberately — every app here lints
      // under ESLint with semicolons, and a false positive on a normal chain
      // would block real work, which is far worse for a blocking guardrail.
      if (/^\s*(await\s+)?expect\(.+\)\s*;\s*$/.test(line) && !/\)\s*\./.test(line)) return true;
      // (b) A value annotated as `typeof X` and cast back to `typeof X` is the
      // same type on both sides, so no change to X can ever make it fail.
      // This is the exact shape PR #41 shipped as a "drift tripwire" (§9.4).
      if (/:\s*typeof\s+(\w+)\s*=\s*.*\bas\s+.*\btypeof\s+\1\b/.test(line)) return true;
      return false;
    },
  },
  {
    id: "unpinned-deps",
    label: "Pinned dependency versions (no ^ ~ >= > < * or \"latest\")",
    why: "Unpinned dependency ranges (^1.0.0, ~1.0.0, >=1.0.0, latest) allow a fresh npm install to resolve a different version than the one the suite passed against. A dependency bump is only safe when it moves with a tracked change — an unpinned range is a silent drift on every install. Pin to an exact version (\"1.2.3\").",
    exts: [".json"],
    test: (line) => {
      // Match dependency entries whose version value starts with an unpinned specifier.
      // Pinned versions are digits-and-dots only (e.g. "1.2.3").
      // We look for: "key": "<unpinned>", optionally with trailing comma.
      const m = line.match(/^\s*"[^"]+"\s*:\s*"([^"]+)"\s*,?\s*$/);
      if (!m) return false;
      const version = m[1];
      // Exclude special fields that aren't package versions.
      if (version === 'workspace:*') return false;
      // Pinned: digits and dots only (optionally with a leading 'v').
      if (/^(v?\d+\.\d+\.\d+([-.][\w.]+)?)$/.test(version)) return false;
      // Unpinned: starts with ^ ~ >= > < * or is literally 'latest'.
      return /^[\^~>=<*]/.test(version) || version === 'latest';
    },
  },
  {
    id: "ease-in-on-enter",
    label: "Enter animations use ease-out (no ease-in on mount/enter)",
    why: "Ease-in (decelerating into position) on enter/mount animations feels sluggish — the element appears to slow down as it arrives. Use ease-out instead: the element accelerates into view and settles naturally. Ease-in is correct for exit/leave transitions, but those are rare in UI work compared to enter. If this line is on an exit animation, ignore the finding.",
    exts: [".tsx",".jsx",".css"],
    test: (line) => {
      // (a) Tailwind: the bare `ease-in` utility class (not ease-in-out or ease-in-*).
      if (/\bease-in(?!-)\b/.test(line)) return true;
      // (b) Framer Motion / JS animation: `ease: "easeIn"` or `ease: 'easeIn'`.
      if (/ease:\s*["'`]easeIn["'`]/.test(line)) return true;
      // (c) CSS standard ease-in cubic bezier: cubic-bezier(0.4, 0, 1, 1).
      if (/cubic-bezier\(\s*0\.4\s*,\s*0\s*,\s*1\s*,\s*1\s*\)/.test(line)) return true;
      return false;
    },
  },
  {
    id: "text-truncate-missing",
    label: "Truncated text shows an indicator (no overflow-hidden + whitespace-nowrap without truncate/ellipsis)",
    why: "overflow-hidden + whitespace-nowrap clips text invisibly — the user sees a sentence stop mid-word with no ellipsis or fade, and has no way to know content was hidden. Add `truncate` (Tailwind) or `text-ellipsis` alongside the overflow classes so the truncation is visually indicated.",
    exts: [".tsx",".jsx"],
    test: (line) => {
      // The anti-pattern: overflow-hidden + whitespace-nowrap but no truncate
      // indicator. Catches both Tailwind `className="... overflow-hidden ... whitespace-nowrap ..."`
      // and inline styles where the compound pattern exists without truncate/ellipsis/line-clamp.
      if (!/\boverflow-hidden\b/.test(line)) return false;
      if (!/\bwhitespace-nowrap\b/.test(line)) return false;
      // Has the escape hatch: truncate or text-ellipsis means the user knows
      // text is being cut off, which is the right behaviour.
      if (/\btruncate\b/.test(line)) return false;
      if (/\btext-ellipsis\b/.test(line)) return false;
      if (/\bline-clamp-\d\b/.test(line)) return false;
      return true;
    },
  },
];
