// The people the screen can be built for. No React here, so the switch component and the library can both import it.
// Everyone (Task 31) is the default: the reporter's screen in plain English, for someone new to lobbying records.
export const PERSONS = ["everyone", "reporter", "student", "advocacy", "company", "broadcast"] as const;
export type Person = (typeof PERSONS)[number];

export const PERSON_LABELS: Record<Person, string> = {
  everyone: "Everyone",
  reporter: "Reporter",
  student: "Student",
  advocacy: "Advocacy",
  company: "Company",
  broadcast: "Broadcast",
};

export const DEFAULT_PERSON: Person = "everyone";

// Phase 1 builds Everyone, the reporter and the broadcast screens; the other three fall back to the reporter library.
const BUILT: ReadonlySet<Person> = new Set<Person>(["everyone", "reporter", "broadcast"]);
export const isBuilt = (p: Person): boolean => BUILT.has(p);

/** The people the switch offers: the built ones only (Student, Advocacy and Company stay hidden until built, Task 31). */
export const SHOWN_PERSONS: readonly Person[] = PERSONS.filter(isBuilt);

/** Everyone's screens use plain words for the filings' official terms (lib/plain/words.ts); its official wording is a click away. */
export const plainFor = (p: Person): boolean => p === "everyone";
