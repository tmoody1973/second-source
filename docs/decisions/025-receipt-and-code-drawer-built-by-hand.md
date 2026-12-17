# 025. The filing receipt and the code drawer are built by hand, not with shadcn's HoverCard and Sheet

**Decision.** The small card that opens from a line's square (the receipt) and the "Show the code" drawer are two components we wrote (`components/map/LinkReceipt.tsx`, `components/workspace/CodeDrawer.tsx`), not shadcn's HoverCard and Sheet.

**Why this came up.** The Task 24 brief suggested shadcn's HoverCard for the receipt and Sheet for the drawer, "only if needed". Both pieces go in front of a judge. The receipt is how a person checks that a solid line really is one filing, so it has to open for a mouse, a keyboard and a finger. The drawer is filmed beside the map while it draws, so it must not cover the map.

**Options.**
1. *Use shadcn's HoverCard and Sheet* (pre-styled wrappers around the Radix component library). Less code of our own, but Radix's HoverCard opens on mouse hover only and does nothing on touch, and Sheet is built as a modal (a panel that dims and blocks the rest of the page until it is closed), which would cover the map.
2. *Use them and work around them.* Open the HoverCard from our own tap handler and turn off Sheet's overlay and focus trap. We would be fighting both components' defaults and still have to restyle them for the brutalist look.
3. *Write both by hand.* About 40 lines each, plus the open and close handling on the line's square (`components/map/MapLinkEdge.tsx`) and tests. We own the hover, focus, Escape and touch behaviour ourselves.

**What we chose and why.** Option 3, Claude's call within Task 24b. The receipt opens on hover or keyboard focus, stays open while the pointer is over it, and closes on Escape. On touch, the first tap opens it and its own "Open the filing" link opens the filing. The drawer is a plain labelled region over the side panel only, so the map stays fully on screen. Neither needed anything the two components do that our version does not.

**What we gave up.** Radix handles edge cases we now own: keeping a card on screen near the canvas edge (ours always opens below its square and can be clipped at the bottom of the map), and screen-reader announcements we have not tested on a real screen reader. An open card also had to be lifted above the boxes by hand (a review at 1440 by 900 found the boxes covering it).

**How we'll know if this was right.** On a phone, a tap on a square shows the receipt and a second tap on "Open the filing" opens the filing; axe reports no serious violations with a card or the drawer open; and no screenshot shows a receipt cut off at the map's edge or the drawer over the map.

**What actually happened.**
