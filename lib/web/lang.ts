// The "Outside the filings" panel section as OpenUI Lang, written by code from the selected box: no model call. The node id
// goes in as a JSON string literal, so nothing in it can add a statement.
export const OUTSIDE_TITLE = "Outside the filings";
export const OUTSIDE_SUBTITLE = "Web results, not filings. They never become lines on the map, change a count or settle a lead.";

export const outsideFilingsLang = (nodeId: string): string =>
  `root = Section(${JSON.stringify(OUTSIDE_TITLE)}, ${JSON.stringify(OUTSIDE_SUBTITLE)}, [web])\nweb = CoverageList(${JSON.stringify(nodeId)})`;
