# 070: Phone experience: a full-screen map with a bottom sheet, instead of a squeezed desktop page

**Decision.** On screens narrower than 768 px, once a question is asked the map fills the screen and the side panel becomes a bottom sheet (a panel that slides up from the bottom edge, as in Apple Maps) that the person drags between three heights, with a compact top bar, an install icon and the phone's own share sheet.

**Why this came up.** Tarik sent a screenshot of the app on his phone. After a question was asked, the map was squeezed into a sliver beside a 400 px side panel, and the panel then covered most of what was left. The map is the product, and on a phone it was effectively gone. Judges will open the live link on a phone, so the first thing many of them see would have been a broken main screen. Getting this wrong has two costs: a judge who cannot see the map cannot see anything the project claims, and a page that feels like a shrunken desktop site reads as unfinished.

**Options.**
- **A. Stack the map above the panel and scroll the page.** The map would be a strip at the top and the panel below it. Cost: it fixes the sliver but leaves the map small, and the person has to scroll the page past the map to read the panel, which fights the map's own dragging and pinching (a finger on the map would sometimes scroll the page instead).
- **B. A full-screen map with a three-height bottom sheet, plus phone setup** (chosen). The map keeps the whole screen. The sheet rests low ("peek": just its handle and one line), can be pulled to about half the screen, or to nearly full. It adds a compact two-row top bar with a Menu button, room for the notch and home bar (safe-area padding: space the page leaves around the screen's rounded corners and the home indicator), a Home Screen icon so the page can be installed and open without browser bars, buttons 44 px tall (about the size of a fingertip), and the share sheet where the browser has one. Cost: it is the most work and the most new code, and several parts can only be fully judged on a real phone.
- **C. A native app.** A real iPhone app would feel the most natural. Cost: an App Store build and review, a second codebase, and nothing a judge can open from a link.

**What we chose and why.** B. The call was joint: Claude recommended B and Tarik approved it on 2026-12-19. B is the only option that keeps the map usable with one thumb while still opening from a plain link. It was built in layers so that the full-screen map and sheet alone fix the original screenshot, and the rest (icon, top bar, share, touch sizes) came after.

**What we gave up.**
- **Never tried on a real iPhone.** Launching from the Home Screen and the real share sheet were not tried on a device. There is no WebKit (Safari's engine) on the build machine, so the phone checks ran in Chromium pretending to be a phone. Anything specific to Safari is unchecked.
- **No haptics (small taps you feel).** iPhone Safari has no vibration feature a web page can call, so the sheet gives no tap feedback there.
- **A tiny map in one case.** On a phone held sideways (844 by 390), when the ranking sentence reports a partial list from lda.gov (the Senate's lobbying disclosure site), the sentence takes four lines and leaves a map only 64 px tall.
- **The sheet's peek title is cut with an ellipsis** (a trailing "...") when the selected box's name is long.
- **The In-house tag's tap area shrinks as the map is zoomed out.** It is sized in map units, so it is a full 44 px only at the map's normal zoom.
- **A moment of the wrong layout on a saved link, sideways only.** A saved link is first sent as plain page markup and then "wakes up" in the browser (hydration: the page's JavaScript takes over the markup). Held upright (under 768 px wide) the markup now shows the map full width with no side panel, so no panel-only screen shows; in my slowed-processor test the map showed first, with the long desktop key under it, and then the sheet appeared at peek. A phone held sideways is 768 px or wider, so there the old desktop column can still show for a moment (I did not measure it after the change).
- **The page markup before it wakes up still shows the top bar without its Menu button, and the long desktop key.** Both are replaced as soon as the page's JavaScript runs.
- **One desktop pixel change.** On the `/learn` walkthrough's last screen at desktop width, a map box used to paint over the sticky bottom bar and hide its hint; the bar now covers the map. It is a bug fix that came with the phone work (the bar was given a stacking order), and it is the only desktop change I found: the desktop home page and a saved board at 1280 by 800 are byte-identical in my screenshots, and I compared `/learn` before and after at the same scroll position. I did not compare every desktop screen.
- **The map is unchanged.** The same "Show on the map" maps are draw-only. The phone work does not change any record, line or label on them.

**How we'll know if this was right.**
- Open the live link on a phone: after a question the map fills the screen, the sheet drags between three heights, and tapping a box shows its panel without the map disappearing.
- No sideways page scroll on any route (home, topic picker, walkthrough, board, saved links, About).
- Before demo day, test it on one real iPhone (Safari and Home Screen launch) and one Android phone, and write down anything that differs from the Chromium checks.

**What actually happened.**
