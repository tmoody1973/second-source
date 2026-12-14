# Second Source in plain English

Dec 12, 2026 · @Tarik Moody

## What it is

Second Source helps you find out who is paying to influence a law, and shows you the proof.

Companies and interest groups are required to report what they spend on lobbying. Campaigns are required to report who gives them money. Congress publishes every bill, committee and vote. All of that is public, but it sits on separate government websites that are hard to search and harder to connect.

Second Source connects them. You type a name, a bill or a question. It draws a map of who is linked to whom, and every line on that map is a real filing you can open. When it spots something unusual, it also shows you the innocent explanations to rule out before you tell anyone.

The name comes from a newsroom rule: nothing runs on a single source. Every line on the map has a record behind it, and every lead is checked before you repeat it.

## Who it is for

Five kinds of people use it. They all draw on the same public records, but each sees screens built for their job.

| Who | Why they open it | What they walk away with |
| --- | --- | --- |
| A reporter | To find a story lead and check it before pitching an editor | A memo with every claim linked to its filing |
| A student | To understand how lobbying and campaign money work, using real examples | A report with proper citations, and a practice case to learn on |
| An advocacy group | To see who else is working on a bill and which lawmakers to contact | A call sheet and a one-page brief |
| A company | To see what its own public record looks like before a reporter looks | A report on its filings and how it compares with similar companies |
| A TV newsroom | To walk viewers through a money trail live on a big screen | A rehearsed, locked sequence an anchor can tap through on air |

**A reporter's ten minutes**

Dana covers technology policy. She types "who started lobbying on AI bills this year?" A map appears with the new names. She taps one company. Its branch opens: the lobbying firm it hired, what it paid, and a lobbyist who used to work for the committee writing the bill. Second Source flags that as a lead and lists what to rule out. She taps the first check. The lead holds. She pins it, downloads a memo with the filings attached, and sends it to her editor.

**A student's assignment**

Marcus has a paper due on how a bill becomes law. He picks a bill and sees its timeline, its sponsors and the groups that reported lobbying on it. Each term he does not know has a plain explanation one tap away. He practices first on a made-up case that comes with the tool, then writes about the real one with citations Second Source formats for him.

**An advocacy group's meeting prep**

A three-person nonprofit has meetings on Capitol Hill next week. They enter their bill. Second Source shows which organizations have reported lobbying on it and which committee members have received the least money from those organizations. They print a call sheet.

**A company's self-check**

A government affairs director asks "what would a reporter find about us?" Second Source runs the same checks a journalist would, on the company's own filings, and shows where its lobbyists' donation reports do not match what campaigns reported.

**A newsroom's live segment**

A producer builds a map in the afternoon and locks it. That evening the anchor taps through it on the studio wall, one link at a time, with the source shown under every number.

## How you use it

Seven steps, and you can stop after any of them.

1. **Say who you are.** Choose reporter, student, advocacy, company or broadcast. This changes what the screens show and what you can export.
2. **Start with anything.** Type a question, a bill number, a person's name or a company. You can also paste a paragraph from an article.
3. **Look at the map.** Circles and boxes are people, organizations, committees and bills. Lines are the connections between them.
4. **Tap to go deeper.** Tap any item and two things happen: more connections appear around it, and a panel opens on the right with the details. A company shows its spending. A lobbyist shows where they worked before. A bill shows its history.
5. **Test the leads.** When something looks unusual, Second Source marks it as a lead and lists the ordinary reasons it might mean nothing. Tap each one to check it. The lead ends up marked "holds" or "dropped".
6. **Adjust the view.** Sliders and switches let you change the dates, set a minimum dollar amount, or choose whether to count donations from a company's employees as well as its political committee. The numbers update as you move them.
7. **Keep it or share it.** Save the map and come back later. Download it as a picture, a memo with sources, or a data file. Ask it to watch a topic and it will tell you when something new is filed.

**What you see when you come back**

The home screen is a short list of what is new since your last visit, based on the topics you asked it to watch. For each item you can chase it, dismiss it, or pin it for later.

## How it keeps you honest

Second Source also searches the web, through a service called Exa, to tell you whether a connection has already been reported. Web results are labelled as such, treated as unconfirmed, and never drawn as a solid line.

Second Source is built so that a coincidence cannot quietly turn into an accusation.

- **Solid lines are records.** A solid line means one government filing says so. Tap it and the filing opens.
- **Dashed lines are guesses.** A dashed line means the tool inferred a connection from other records. It stays dashed until a check confirms it.
- **Every lead comes with reasons to doubt it.** A large payment might be a one-time legal fight. A cluster of filings in one month might be the normal quarterly deadline. Those explanations are listed first, and you check them off.
- **Dropped leads stay visible.** If a lead fails its checks, it is greyed out with the reason, so nobody chases it again.
- **Same name is not same person.** Two records are treated as one person or company only when an official ID number or a filing ties them together.
- **It describes, it does not judge.** Screens say what was filed and when. They do not say why someone did something or whether it was wrong.
- **Missing information is stated.** Lobbying reports name the bill but usually not which side the group is on, so Second Source says "lobbied on" and never guesses a position.

This method comes from the Latent Trace toolkit, an open-source project for investigative journalists that Second Source is built on.

## Where OpenUI fits

OpenUI is the reason every answer looks like the right screen and not like a chat reply.

Most AI tools answer in paragraphs. You ask, it types, you read. OpenUI lets the AI answer by assembling a screen out of ready-made parts, the way you might lay out a page from a box of building blocks.

For Second Source we build the blocks: a map, a money table, a timeline, a career history, a checklist, a slider for dates, and about twenty others. When you ask something, the AI chooses which blocks fit, arranges them, and fills them with records. Ask about a bill and you get a timeline. Ask about a lobbyist and you get a career history. Ask it to watch something and you get a form with the settings already filled in.

Three things follow from that:

- **The screen appears as it is being built.** You watch the map grow and the panel fill in, so you are never staring at a spinner.
- **The controls are real.** Sliders, switches and buttons on the screen work directly. Moving a date slider updates the numbers without asking the AI again.
- **Different people get different screens.** A student and a company ask about the same bill and see different layouts, because each is given a different set of blocks.

The AI can only use blocks we built and approved. It cannot invent a chart type or a button that does something unexpected.

Behind the screen, an AI agent built with Vercel's eve framework does the legwork: deciding which records to fetch, running the checks, and remembering your investigation between visits.

## What it will not do

Second Source shows what is on the public record. It cannot show what was never filed, and it does not decide what the records mean.

- **It does not prove wrongdoing.** A donation and a vote close together are two facts. Whether one caused the other is for reporting to establish.
- **It does not cover everything.** At the start it uses federal campaign finance, federal lobbying, and Congress. State and local records, and money that is not required to be disclosed, are outside it.
- **It does not know a group's position.** Lobbying reports say which bill, not which side.
- **It can be wrong about matches.** Names are messy. That is why uncertain links are dashed and why you can open every source.
- **It does not replace a phone call.** A lead that holds is a reason to ask someone for comment, not a finished story.

Always open the underlying filing before you publish or act on anything it shows.
