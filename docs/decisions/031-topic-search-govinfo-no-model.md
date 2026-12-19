# 031. A typed topic finds bills through GovInfo's search, and no model reads the topic

**Decision.** When someone types a topic such as "insulin prices" on the home screen or on /learn, the app looks for bills of the current Congress in GovInfo's search service (the Government Publishing Office's search across the official text of every bill). It tries bill titles first, then the full text. It shows each match as Congress.gov records it: the official title, the bill number, the latest action and the sponsor. The person picks one. No AI model reads the topic, suggests search words or chooses a bill.

**Why this came up.** Task 32c asked for a box where a beginner can type any topic and get real bills to pick from, with "a keyword search of the current Congress" as the source. Congress.gov is where the rest of the app reads bills, but its API (application programming interface, the way one program asks another for data) has no keyword search: its bill list ignores a search word and returns every bill. Getting the source wrong had two costs. A list of bills that do not match the topic would teach the wrong thing. A model that picks a bill quietly would break the rule that the person decides, and could pick a bill that does not exist.

**Options.**
1. *GovInfo's search, titles then text (chosen).* It is free and uses the same api.data.gov key the app already has for Congress.gov. Cost: one more outside service that can be down, and its matching is literal. "AI voice cloning" finds no bill title with all three words, so the app falls back to the text and finds 18 bills, some of which only mention the words in passing.
2. *Ask a model for search words, then search.* It could turn "drug costs" into "prescription drug prices". Cost: model spend on every topic, a slower answer, and a model shaping what a beginner sees. The brief allowed it only for keywords, under the caps.
3. *Page through Congress.gov's whole bill list and match titles ourselves.* No new service. Cost: the 119th Congress has well over ten thousand bills, so each topic would mean dozens of requests, and the text of a bill could not be searched at all.

**What we chose and why.** Option 1. Claude chose it in Task 32c; Tarik has the final say. It is the only option that searches real bill text in one or two requests at no model cost. The topic's words are cleaned before they are sent (letters and digits only, common words such as "who" and "lobbied" dropped, at most six words), so nothing typed can act as a search command. Each result is read again from Congress.gov, so the title, status and sponsor on screen are Congress.gov's own record. A bill Congress.gov does not describe just then is left out and counted ("Congress.gov did not answer for 1 more"). After a pick, the bill's lobbying forms are loaded exactly as a bill question loads them: every form on lda.gov that names that bill in this Congress, amendments applied, through the same checked code. Both steps count one reply against the guest's and the network's daily caps, at no cost.

**What we gave up.**
- *Synonyms.* A topic finds only bills that use its words. "Drug costs" will not find a bill titled "Lower Prescription Prices Act". The screen says which words it searched for, so the person can try other words.
- *Ranking.* Bills appear in GovInfo's own order, title matches first. The app does not judge which bill is most relevant, and a text match can be a bill that mentions the words once.
- *Older Congresses.* Only bills of the current Congress are offered or opened, because the walkthrough's forms are counted for this Congress only.
- *A second outside dependency.* If GovInfo is down, the box says "Could not check" and shows no bills, even though Congress.gov may be up.
- *Speed on a pick.* Loading every form that names a busy bill can take up to a minute the first time. The screen says so while it reads.

**How we'll know if this was right.** Typing "insulin prices" lists H.R. 10227 and S. 4189 with their real titles and sponsors, and picking one opens five screens whose names and amounts each link to a filed form. A topic with no bill says "No bills found" and lists the words searched. The Gateway's cost log shows no model call for any topic search or pick. No one reports a listed bill that Congress.gov does not have.

**What actually happened.**
