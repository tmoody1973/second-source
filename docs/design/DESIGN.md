# Design system: Second Source

Brutalist, inspired by Tarik's Milwaukee County War Memorial site (https://war-memorial-five.vercel.app/). The values below were chosen from two screenshots of that site, not read from its code. If you can open the site, check its real fonts and colours and tell Tarik where these differ.

The mockups in `mockups/` are the reference. Each exists as a PNG and as standalone HTML with exact values inline.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| ground | `#0E0E0B` | Page and map background |
| panel | `#171712` | Side panel, cards, nodes, inputs |
| bone | `#E9E6DC` | Text, borders, lines on the map, active controls |
| mute | `#A9A69A` | Secondary text and labels |
| rule | `#4A483F` | Table rules and quiet dividers |
| dim | `#6E6C62` | Comparison bars that are not the subject |
| coral | `#F0705A` | The one accent: selection, leads, links, the range control |

Rules:

- One accent only. Coral means "look here": the selected node, an open lead, a source link, the primary action in presentation mode.
- Active controls invert: bone background with dark text. Do not use coral for ordinary button states.
- Dark text on coral and on bone is `#171712`.
- Meaning never rests on colour alone. Solid against dashed lines, and words such as "Checked" or "Open", carry it too.

## Type

| Role | Font | Notes |
| --- | --- | --- |
| Headings | Archivo Black | Uppercase. Wordmark, screen titles, section bars |
| Body | Space Grotesk | 400, 500, 600 |
| Labels, numbers, source IDs, component names | Space Mono | Uppercase with letter-spacing for labels; plain for numbers |

- Buttons, selects and table headers are uppercase with about 0.06em letter-spacing.
- Node titles on the map stay in mixed case so long names fit.
- Body text is 13 to 15px in the side panel, never below 12px. Presentation mode uses 20px and up, with 56px titles and figures up to 88px.

## Shape

- Square corners everywhere. No radius.
- Borders are 2px bone on containers, nodes and buttons, and 1px `rule` inside tables.
- No shadows, no gradients, no blur.
- Section headers can invert into a full-width bone bar with dark text.
- Touch targets are at least 44px tall in the app and 72px in presentation mode.

## The map

- Node: panel background, 2px bone border, title in bold with the kind beneath.
- Selected node: 2px coral border.
- Solid line: 2px bone. One filed record.
- Dashed line: 2px bone, 6 on 6 off. Inferred, or a web result. Never drawn solid until its checks pass.
- Lead: a coral chip placed near the link it concerns.
- Lines run horizontal and vertical with right-angle bends.
- Keep a legend on the canvas at all times.

## Layout

- Workspace: a 64px top bar, the map at two thirds of the width, the side panel at one third (480px at 1440).
- Side panel: 24px padding, 16px between blocks, actions pinned to the bottom.
- Presentation mode: 16:9, 80px margins, the map on the left, figures and the step list on the right, source line and step controls along the bottom.

## Accessibility

- Text contrast of 4.5 to 1 or better, including small grey labels.
- Real `button`, `a`, `input`, `select` and `label` elements. No click handlers on plain `div` elements.
- Every arrow or link on the map has a text equivalent, such as "From Acme PAC to Sen. Example, donation".
- The whole map must be usable from the keyboard: move between nodes, open a node, run a check.

## Mockups

| File | Shows |
| --- | --- |
| `01-workspace-map-and-organization` | The main screen: map, organization panel, controls |
| `02-panel-lead-and-checks` | A lead with four checks, two run |
| `03-panel-lobbyist` | Career line, clients, a near match |
| `04-panel-member-of-congress` | Portrait slot, committees, bills, money received |
| `05-panel-watch-form` | Saving a watch |
| `06-presentation-mode-16x9` | The broadcast view, locked for air |
| `07-kit-map` to `11-kit-outputs` | Every one of the 41 components, by group |

All names and numbers in the mockups are invented.
