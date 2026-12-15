/**
 * Rationale sentences that state how students reached their answers as fact:
 * "students found the right values but recorded them in the wrong order". The
 * chosen answers show what was chosen, never how, and the boss's review asked
 * for exactly this to stop. Measured 2026-12-14 on every past run: 53 of 462
 * distinct rationales hit, and the hits read as that claim.
 */
const PROCESS_CLAIMS = [
  /\b(?:students?|they)\s+(?:have|had|know|knew|solved|found|got|reached|computed|calculated|worked|understand|understood|did|are\s+[a-z]+ing|were\s+[a-z]+ing)\b/i,
  /\b(?:but|then)\s+(?:records?|recorded|writes?|wrote|reports?|reported|misreport\w*)\b/i,
  /\b(?:solved|found|computed) (?:it |the \w+ )?correctly\b|\bcorrectly (?:solved|found|computed)\b/i,
];

export function processClaims(selections) {
  return selections.flatMap((sel) => (sel.picks ?? []).flatMap((p) => {
    const hit = PROCESS_CLAIMS.map((re) => String(p.rationale ?? '').match(re)).find(Boolean);
    return hit ? [{ title: sel.title, templateId: p.templateId, match: hit[0] }] : [];
  }));
}
