# Phone experience: design

Date: 2026-12-19. Author: Claude (controller). Approved by Tarik on 2026-12-19 ("fix the phone map and make the experience feel good on smartphones using UX best practices ... native iPhone effect or similar", then "yes" to approach B). Local only: no push, no deploy until Tarik approves each.

## Intent

A judge, or anyone, opens the link on a phone. Today, after a question is asked, the map is 0 px wide beside a 400 px side panel at 390 px, so the product's main screen is missing. Beyond that fix, the page should feel like it belongs on an iPhone: no browser clutter once installed, nothing under the notch or home bar, a bottom sheet that behaves like Apple Maps, targets a thumb can hit, no surprise zoom.

## Goals

- At widths under 768 px (`max-md`, the breakpoint the code already uses): after a question, a full-width map with the side panel as a draggable bottom sheet (peek, half, full).
- Safe areas respected; page launches full screen when added to the Home Screen; status and address bars take the app's near-black.
- Compact phone top bar; the iOS share sheet for Share where the browser has it.
- Touch targets 44 px, no double-tap delay, visible pressed states, inputs at 16 px so iPhone does not zoom on focus, pinch zoom left on (never `maximum-scale` or `user-scalable=no`).
- Every route reads at 390 px with no sideways page scroll: home, picker, walkthrough, board, saved links, about.

## Non-goals and anti-goals

- No change at 768 px and wider: desktop layout, copy, tests stay as they are. Anti-goal: a phone fix that moves a desktop pixel.
- No native app, no App Store, no service worker or offline mode, no push.
- No haptics. Checked against several current sources: Safari on iPhone has no vibration API and the one workaround was patched in iOS 26.5. Android-only vibration is not worth its code.
- No new data, no model calls, nothing that touches product rules 1 to 8.

## What was read (code and docs)

- `components/workspace/Workspace.tsx`: `main` is a flex row; map section `flex-1`; panel wrapper `w-[400px] shrink-0 xl:w-[480px]`; home-only `max-md:flex-col` stack (commit 0e1c9ee). Page height is `h-dvh`. "Expand" is hidden below `lg`. Selecting a box sets `inv.selectedNodeId`, which the map focuses (`Fit focusId`).
- `components/map/MapCanvas.tsx`: React Flow with `nodesDraggable={false}`; React Flow's defaults already pan by drag and zoom by pinch (`panOnDrag`, `zoomOnPinch` true, per its docs). Legend and Fit button sit under the canvas with `px-6 pb-5`.
- `components/workspace/TopBar.tsx`: wordmark, ask box, Share, Show the code, person select, About, all wrapping at phone width. `components/controls/AskBox.tsx`: input is `text-[15px]` (iPhone zooms the page on focus below 16 px).
- `components/workspace/ShareControl.tsx`: popover is `w-[380px]` absolute, wider than a 390 px screen's usable area; copies with `navigator.clipboard`.
- `app/layout.tsx`: no `viewport` export, no theme color, no manifest, no icons; there is no `public` folder.
- Next.js docs (looked up): `export const viewport: Viewport = { viewportFit: "cover", themeColor, colorScheme }`; `app/manifest.ts` returns a `MetadataRoute.Manifest` with `display: "standalone"`.

## Approaches

| | What | Verdict |
|---|---|---|
| A | Stack the panel under the map on phones | Fixes the 0 px map only; feels like a squeezed desktop page |
| B | Full-screen map plus bottom sheet, compact bar, install and safe-area setup, share sheet, touch polish | Chosen (Tarik's pick, built in layers so layer 2 alone fixes the map) |
| C | Wrap as a native app | Rejected |

## Design (B)

1. **Phone setup.** `viewport` export: `viewportFit: "cover"`, `themeColor` and `colorScheme: "dark"` from the ground color in `docs/design/DESIGN.md`. `app/manifest.ts` (name, short name, `start_url: "/"`, `display: "standalone"`, background and theme colors, icons). Icons generated in code (Next's `app/icon` and `app/apple-icon` conventions or equivalent), a plain "2S" mark in the existing palette, no real organization's logo. `appleWebApp` metadata (capable, title; status bar style chosen together with safe-area padding on the top bar).
2. **Bottom sheet.** Below 768 px, once a question is asked (`!isHome`), the map section fills the screen and the panel `aside` becomes a sheet anchored to the bottom with three snaps: peek (handle plus one line: the selected box's name or "Side panel"), half (about half the screen), full (just under the top bar). The handle is a real button (`aria-expanded`, Enter and Space cycle snaps); dragging the handle row moves the sheet with pointer events, releases snap by position and velocity, spring-like easing (an iOS-feeling curve), no motion under `prefers-reduced-motion`. Only the handle row drags in this version, so panel scrolling and map panning never fight the sheet. The sheet body scrolls on its own with `overscroll-behavior: contain`. Tapping a box raises the sheet to half and the selected box stays visible above it; a map still streaming keeps the sheet at peek. Home (no question) keeps the existing stacked layout. Landscape phones (short height) offer peek and full only.
3. **Map under the sheet.** The map's bottom controls (Legend, Fit button, figure line) sit above the sheet's peek height plus the bottom safe area; the map is not resized while a drag is in progress.
4. **Compact top bar.** Below 768 px: row one is the wordmark and one 44 px Menu button; row two is the ask box at full width. Menu opens a popover or sheet holding Share, Show the code, the person switch and About (focus managed, Escape closes, closes on outside tap). Saved links keep their question and SAVED badge line. Share: after the link is made, a second press ("Share…") calls `navigator.share({ url })` when the browser offers it (a fresh tap, because Safari wants the gesture), otherwise the existing copy; the popover never exceeds the screen width.
5. **Touch polish.** Inputs, selects and textareas at 16 px below 768 px; `touch-action: manipulation` on controls; `-webkit-tap-highlight-color` off with an explicit pressed state in the existing look (invert or coral outline) on buttons and links; `overscroll-behavior` set so the map never scrolls the page and no scroller chains; all controls 44 px; safe-area padding on top bar, sheet, dialogs (`WalkDialog`, `ActPicker`) and left and right for landscape.
6. **Other routes.** Home, topic picker (cards stack, the two buttons wrap), walkthrough, committee board (wide table scrolls inside its own box), saved links, about and presenter pages: no sideways page scroll at 390, 430 and 844 by 390 landscape.

## Left to the builder (log each as a ruling)

- The exact snap heights, easing numbers, velocity threshold; whether the sheet lives in a new `components/workspace/BottomSheet.tsx` with its snap maths in a pure, unit-tested file.
- Status bar style (`black-translucent` only if the top bar pads by the top safe area).
- Icon drawing; how Playwright emulates touch drags (WebKit device profile if installed, else Chromium with `isMobile`, `hasTouch` and an iPhone viewport).

## How we will know it is right

- Existing unit and e2e suites stay green (desktop unchanged), plus a desktop screenshot at 1280 before and after.
- New phone e2e at an iPhone profile (390 by 844), 430 by 932 and 844 by 390: map at least 300 px wide after a question; sheet snaps by button, keyboard and drag; tapping a box raises the sheet and the box is visible; no sideways page scroll on each route; inputs 16 px; viewport meta has `viewport-fit=cover` and no `maximum-scale`.
- Screenshots viewed by the controller at each size. Not verifiable here: a real iPhone (Home Screen launch, the share sheet, Safari's toolbar behavior). Tarik tries those after a deploy.
Decision record: `docs/decisions/070-phone-experience.md`.
