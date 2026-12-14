# Second Source: project rules

Second Source is a map-first investigation tool for money in politics. One sentence goes in; a working map and a purpose-built side panel come out. There is no chat transcript anywhere in the product.

## Read first

`docs/HANDOFF.md` for what is decided and open, `docs/PRD.md` for requirements, `docs/COMPONENTS.md` for the component library, `docs/design/DESIGN.md` for the look.

## How we work

- Use the Superpowers skills: brainstorming before new work, writing-plans before code, test-driven-development while coding, verification-before-completion before any claim that something works.
- Phase 0 in `docs/SCENARIOS.md` comes before application code. No screens until `docs/SCENARIO-RESULTS.md` exists and Tarik has read it.
- Do not cut scope or mark items "if time" because of a time estimate. Order the work and report progress; Tarik decides what to drop.
- Read what you are given in full. Tarik has had to correct assistants for skimming repositories and briefs.
- Small commits with clear messages. Never commit `.env.local` or any key.

## Product rules that must never break

1. **A solid line is one filed record.** Every solid link on the map opens the exact filing behind it. Anything inferred is dashed until its checks pass.
2. **Web results never become solid lines.** Anything from Exa is labelled as a web result, stays tentative, and can only raise a lead or support a check.
3. **Names never merge on a name match alone.** Two records become one entity only on a shared identifier. Otherwise show a near match and let the person decide.
4. **Records and dates only.** Screens never state or imply motive, intent or wrongdoing. Say "lobbied on", never "lobbied for" or "against", unless the filing says so.
5. **No result is a result.** When a source returns nothing, say "no records found" and draw nothing.
6. **Every lead opens with what could rule it out.** A lead ends as "holds" or "dropped", and a dropped lead stays visible as dropped.
7. **Nothing is generated live in presentation mode once a storyboard is locked.** Locked steps replay saved records.
8. **No invented data in the app.** Sample names such as Acme AI and Sen. Example belong to the mockups and the practice case only.

## Stack

Next.js on Vercel, OpenUI (`@openuidev/react-lang` and related packages), a Vercel eve agent with typed tools, Vercel AI Gateway, Clerk, Neon Postgres with Drizzle, shadcn/ui with Tailwind, React Flow for the map canvas registered as an OpenUI component, Exa for web context. The Latent Trace toolkit supplies the method and the lobbying screens. Details and open choices are in `docs/PRD.md` and `docs/HANDOFF.md`.

## Credit and licence

The method and the lobbying screens come from the Latent Trace toolkit (Apache-2.0 code, CC BY 4.0 documentation). Keep its licence notice with anything copied or ported, and credit Latent Trace in the README and the app's about screen.

## Design

Brutalist: near-black ground, bone borders, square corners, heavy uppercase headings, one coral accent. Tokens and rules are in `docs/design/DESIGN.md`. Use real buttons, links, inputs and labels; keep text contrast at 4.5 to 1 or better.
