// The five people the screen can be built for. No React here, so the switch component and the library can both import it.
export const PERSONS = ["reporter", "student", "advocacy", "company", "broadcast"] as const;
export type Person = (typeof PERSONS)[number];

export const PERSON_LABELS: Record<Person, string> = {
  reporter: "Reporter",
  student: "Student",
  advocacy: "Advocacy",
  company: "Company",
  broadcast: "Broadcast",
};

// Phase 1 builds the reporter and the broadcast screens; the other three fall back to the reporter library.
const BUILT: ReadonlySet<Person> = new Set<Person>(["reporter", "broadcast"]);
export const isBuilt = (p: Person): boolean => BUILT.has(p);
