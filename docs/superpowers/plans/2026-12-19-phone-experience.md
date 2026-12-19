# Phone experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 0 px map on phones and make the whole app feel right on an iPhone: bottom sheet, safe areas, installable, compact bar, native share sheet, thumb-sized targets.

**Architecture:** Everything below 768 px (`max-md`) only. A new `BottomSheet` turns the side-panel `aside` into a three-snap sheet once a question is asked; `app/layout.tsx` and a manifest give the phone its setup; the top bar collapses to wordmark, Menu and ask box; global touch CSS in `app/globals.css`.

**Tech Stack:** Next.js 16.5.1 (viewport export, `app/manifest.ts`, icon file conventions), React 19, Tailwind, React Flow (`@xyflow/react`), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-19-phone-experience-design.md` (read first; it is the authority).

## Global Constraints

- Phone rules apply only below 768 px (`max-md`); desktop (768 and up) must not change. Existing unit and e2e tests stay green.
- Never set `maximum-scale` or `user-scalable=no`; pinch zoom stays on.
- Touch targets 44 px; text contrast 4.5:1; real buttons and links; brutalist look from `docs/design/DESIGN.md`; reduced motion respected.
- Inputs, selects and textareas are 16 px or larger below 768 px.
- No new data, no model call, no change to product rules 1 to 8 or the wording checks (no banned phrases).
- Look up current docs (Context7) before using any Next.js, React Flow or Playwright API not already used in the repo, at the pinned versions, and say what was checked in the report.
- Local commits only. No push, no deploy. Never touch `.env.local` or a key. Add files to commits by name; leave `docs/MARKETING.md` alone.
- New files under 400 lines. Tests use no network.

## Review Focus

1. Desktop at 768 px and wider unchanged (existing e2e green; screenshot at 1280 before and after). (All tasks)
2. The sheet works without a pointer: a button with `aria-expanded` cycles snaps, Enter and Space work, Escape and focus order are sane, nothing traps focus. (Task 2)
3. The sheet never hides the selected box, the ask box or the top bar; the map streams under a peeking sheet. (Task 2)
4. Gesture conflicts: a drag on the map pans the map, a drag on the handle moves the sheet, a scroll inside the sheet scrolls the sheet and never the page. (Task 2)
5. Inputs 16 px on phone, pinch zoom allowed, safe-area padding present, no sideways page scroll on any route at 390, 430 and 844 by 390. (Tasks 1, 4, 5)

---

### Task 1: Phone setup (viewport, theme, install, touch CSS, input size)

**Files:**
- Modify: `app/layout.tsx`, `app/globals.css`, `components/controls/AskBox.tsx`, and every other input or select found by `rg -n "<input|<select|<textarea" components app`
- Create: `app/manifest.ts`, icon files via Next's `app/icon` and `app/apple-icon` conventions (code-generated "2S" mark, existing palette)
- Test: `tests/unit/app/phone-setup.test.ts` (new)

**Interfaces:**
- Produces: `viewport: Viewport` export (`viewportFit: "cover"`, `themeColor`, `colorScheme: "dark"`; no scale limits); `manifest(): MetadataRoute.Manifest` with `display: "standalone"`; metadata `appleWebApp`.

- [ ] **Step 1: Failing tests.** `viewport` has `viewportFit: "cover"` and no `maximumScale` or `userScalable`; `manifest()` returns `display: "standalone"`, `start_url: "/"`, names, icons; a source scan test asserts each input class list at phone width resolves to 16 px or larger (use a `max-md:text-base` convention you can grep, plus the AskBox and picker inputs by name).
- [ ] **Step 2: Run, FAIL.**
- [ ] **Step 3: Implement** the exports and files; ground color from `docs/design/DESIGN.md`; global CSS under `@media (max-width: 767px)`: `touch-action: manipulation` on `button, a, input, select, summary, [role=button]`, tap highlight off, a pressed state for buttons and links in the existing look, `overscroll-behavior` on the map region and scrollers; `appleWebApp` status bar style chosen with safe-area padding (log a ruling).
- [ ] **Step 4: Run, PASS;** tsc and eslint clean. Commit `feat: phone setup, viewport, manifest, touch CSS, 16 px inputs`.

### Task 2: The bottom sheet and the phone map layout (fixes the 0 px map)

**Files:**
- Create: `components/workspace/BottomSheet.tsx`, `lib/workspace/sheet-snap.ts` (pure snap maths), `tests/unit/workspace/sheet-snap.test.ts`, `tests/unit/workspace/bottom-sheet.test.tsx`
- Modify: `components/workspace/Workspace.tsx` (the `main`, map section and `aside` wrapper below 768 px, once `!isHome`), `components/map/MapCanvas.tsx` (bottom controls clear the peek height and safe area)
- Test: `tests/e2e/phone-map.spec.ts` (new)

**Interfaces:**
- Produces: `type Snap = "peek" | "half" | "full"`; `nextSnap(current: Snap, landscape: boolean): Snap` (cycle for the button); `settle(dy: number, velocity: number, from: Snap, heights: Record<Snap, number>): Snap` (release rule); `<BottomSheet snap onSnap peekLabel>{children}</BottomSheet>`.
- Consumes: `inv.selectedNodeId` (raise to half when a person taps a box; stay at peek while the map streams), `isHome` (unchanged layout), the existing panel children.

- [ ] **Step 1: Failing tests.** Pure: `nextSnap` cycles peek, half, full, peek; landscape skips half; `settle` picks the nearest snap, a fast flick goes one step further in its direction, never past the ends. Component: handle is a `button` with `aria-expanded` false at peek and true otherwise; Enter and Space cycle; Escape from full returns to half; reduced motion removes the transition class. E2E at 390 by 844 (iPhone profile, touch): after a question the map is at least 300 px wide; the sheet shows peek; tapping a box raises it to half and the box is inside the visible map area; dragging the handle moves the sheet; dragging the map pans the map and leaves the sheet; scrolling the sheet body leaves the page still; at 1280 the layout is the existing side by side.
- [ ] **Step 2: Run, FAIL.**
- [ ] **Step 3: Implement.** Handle row only drags (pointer events with capture, `touch-action: none` on that row); snap transform with an iOS-like curve and a short duration; sheet body `overscroll-behavior: contain`; heights from `dvh` and safe-area insets; map controls offset by the peek height. Desktop branch of `Workspace.tsx` unchanged byte for byte where possible.
- [ ] **Step 4: Run the new tests plus existing `tests/unit/workspace`, `tests/unit/components` and the e2e specs home-panel, workspace, committee-board, saved-example, committee-tap, panel-tabs, demo-path, PASS;** tsc, eslint. Commit `feat: phone map with a bottom sheet`.

### Task 3: Compact phone top bar, Menu, share sheet

**Files:**
- Create: `components/workspace/PhoneMenu.tsx`, `tests/unit/workspace/phone-menu.test.tsx`
- Modify: `components/workspace/TopBar.tsx`, `components/workspace/ShareControl.tsx`
- Test: `tests/e2e/phone-bar.spec.ts` (new)

**Interfaces:**
- Produces: `<PhoneMenu>` holding Share, Show the code, person switch, About (focus moves in, Escape and outside tap close, returns focus to its button); ShareControl: after the link exists a "Share…" button calls `navigator.share({ url })` when `typeof navigator.share === "function"`, else the existing copy; the popover is at most the screen width minus 32 px.

- [ ] **Step 0 (added by controller after Task 2 screenshots): give the map its room.** At 390x844 after a bill map the top bar (about 200 px) plus the map status paragraph above the canvas (`MapStatus` / bill scope line, about 290 px) leave only about 165 px of map at peek, and 15 px at 844x390. On phones (use `PHONE_QUERY` from `lib/workspace/sheet-snap.ts`, which also matches a short touch screen, for the bar AND this paragraph so landscape phones get the compact layout too): fold the status text into one summary line (for example "Map · 22 nodes · 0 leads") plus a 44 px "Details" button (`aria-expanded`) that opens the full paragraph in place; every word stays reachable, nothing is removed or reworded (rules 4 and 5 unaffected); "Walk me through this" stays visible. Target at 390x844 peek: map region at least 300 px tall, and at 844x390 at least 160 px tall; assert both in e2e. Desktop unchanged.
- [ ] **Step 1: Failing tests.** Below 768 px the bar has the wordmark, one Menu button (44 px, `aria-expanded`) and the ask box; the four controls are inside the menu, not in the bar; at 768 and up the bar is as before. ShareControl: with `navigator.share` stubbed present, the second press calls it with the link and does not copy; absent, it copies; the box width never exceeds `100vw - 32px`. E2E 390: top bar height at most 120 px, ask box 16 px font, no sideways scroll, Menu items reachable by keyboard.
- [ ] **Step 2: Run, FAIL.**
- [ ] **Step 3: Implement.** Saved links keep their question and SAVED badge line and "Ask your own question".
- [ ] **Step 4: Run new tests, existing workspace tests, TopBar e2e;** tsc, eslint. Commit `feat: compact phone top bar and share sheet`.

### Task 4: Touch polish and safe-area audit

**Files:**
- Modify: whichever components fail the audit (list them in the report), `app/globals.css`
- Create: `tests/e2e/phone-touch.spec.ts`

- [ ] **Step 1: Audit, written as a test.** At 390 by 844 and 844 by 390 list every `button, a, input, select, [role=button]` on home, picker, walkthrough and a saved board; assert each is at least 44 by 44 (inline text links in running sentences excepted and named) and that padded containers include `env(safe-area-inset-*)` where fixed to a screen edge (top bar, sheet, `WalkDialog`, `ActPicker`). Run: FAIL lists the offenders.
- [ ] **Step 2: Fix the offenders** with the smallest class changes below 768 px; legend and Fit button clear the sheet in landscape too.
- [ ] **Step 3: Run, PASS;** existing suites; tsc, eslint. Commit `fix: 44 px targets and safe areas on phones`.

### Task 5: Every route at phone width

**Files:** modify what fails; test `tests/e2e/phone-routes.spec.ts` (new)

- [ ] **Step 1: Failing test.** For `/`, `/learn`, a topic picker result (stub or fixture, no network), a walkthrough, `/s/<the three saved example ids>` (skip if absent in the server's DB, as `saved-example.spec.ts` does), `/about`: at 390, 430 and 844 by 390, `document.documentElement.scrollWidth <= innerWidth`, no element's right edge past the screen except inside a named scroll box, the two picker buttons wrap, the committee board table scrolls inside its own box.
- [ ] **Step 2: Fix** failures (no desktop change). **Step 3: Run, PASS.** Commit `fix: no sideways scroll on any route at phone width`.

### Task 6: Verify and record

- [ ] **Step 1:** Full unit, e2e, tsc, eslint at low machine load.
- [ ] **Step 2:** Real-browser screenshots at 390 by 844, 430 by 932 and 844 by 390 of: home, picker, walkthrough, a saved board with the sheet at peek, half and full, the menu open, the share box; and 1280 by 800 of home and a saved board. View each and report what you saw, including anything off.
- [ ] **Step 3:** Decision entry `docs/decisions/070-phone-experience.md` in plain English per the user's global format (Decision, Why now, Options A, B, C, What we chose, What we gave up, How we will know; leave "What actually happened" blank). One README sentence listing what works on phones, nothing unverified (say real iPhone Home Screen launch and share sheet are untested on a device).
- [ ] **Step 4: Commit** `docs: phone experience decision and README`.
