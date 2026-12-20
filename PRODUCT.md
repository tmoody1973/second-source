# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary visitor of the /welcome page: hackathon judges for Burn The Chat (OpenUI), who have a few minutes to score Usefulness, Interface fit and UX Polish. Second: the public, including people who do not know how lobbying disclosure works and want to be better informed.

The product's own audiences (from docs/PLAIN-ENGLISH.md): a reader asking who lobbied on a bill, a reporter checking a figure, a congressional staffer, an editor asking where a number came from, and a TV newsroom. Only the "everyone", "reporter" and "broadcast" viewing modes are built today.

## Product Purpose

Second Source is a map-first tool for following lobbying and campaign money in the public record. One sentence goes in; a working map and a side panel come out. There is no chat transcript anywhere in the product. The AI writes OpenUI (a small language for screens) and the app draws it live; names and dollar amounts are filled in by code from the filings, never typed by the model.

Success for /welcome: a visitor understands what the tool is in one screen, can watch the demo, and can launch the app at "/" in one click. First-timers can learn how to get the most out of it.

## Positioning

Every solid line on the map is one filed government form, and opens it. Anything inferred is dashed and says so. Web results are labelled and never become solid lines. Records and dates only, never motive. A neighbouring chat tool could not truthfully make these claims about its answers.

## Operating Context

The data is the Lobbying Disclosure Act filings on lda.gov plus committee and PAC records, with web context fetched through Monid. First answers run on a model through the Vercel AI Gateway, so each new investigation costs real money; saved examples and replays make no model calls. The live site is public.

## Capabilities and Constraints

- Three ways in: a guided walkthrough, a topic search ("Show on the map"), or the person's own question.
- Tap a box to get its panel; Expand shows it at full size; Show the code reveals the streamed OpenUI; share links open a saved map; on a phone the panel becomes a bottom sheet.
- Product rules that must never break (CLAUDE.md): a solid line is one filed record; web results never become solid lines; names never merge on a name match alone; records and dates only ("lobbied on", never "for" or "against"); no result is a result ("no records found"); every lead opens with what could rule it out; replays make no calls; no invented data.
- Credit required: the method and lobbying screens come from the Latent Trace toolkit (Apache-2.0 code, CC BY 4.0 documentation).
- The /welcome page is static and must make no model calls.

## Brand Commitments

Name: Second Source. Voice: plain English, records and dates only. Visual identity is already fixed in docs/design/DESIGN.md and the shipped app (binding, not reopened here).

## Evidence on Hand

- Live site: https://second-source-self.vercel.app. Repo: https://github.com/tmoody1973/second-source.
- Demo films (local files, git-ignored, under .superpowers/sdd/2026-12-14-phase-1-demo-slice/video/): Cut A (60 s, on YouTube), an explainer film (158.5 s) and a 69.5 s cut, with AI-generated narration.
- Real captured screens and saved examples (the NO FAKES Act map, Anthropic lobbying firms, Senate Banking committee board).
- Absent, so never fabricate: testimonials, customer logos, usage numbers, press quotes, awards.

## Product Principles

1. Show the filing. Claims on the page point at a real record or a real screen, never a mockup passed off as the product.
2. Say what it does not know. Limits are stated as plainly as capabilities.
3. Explain for someone who has never heard of lobbying disclosure, without talking down.
4. Never imply motive. The page follows the same record-only rules as the app.

## Accessibility & Inclusion

Real buttons, links, inputs and labels. Text contrast at least 4.5 to 1. Phone-first layout. The narrated films are labelled as AI-generated voice.
