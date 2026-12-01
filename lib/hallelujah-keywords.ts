import type { KeywordEntry } from "@sherpaw/kws";

export const keywordSearchPaths = 28;

// SentencePiece tokens for the English Zipformer model's supported spellings.
export const hallelujahKeywords: KeywordEntry[] = [{
  label: "hallelujah",
  score: 2.15,
  threshold: 0.055,
  matches: [
    { tokens: ["▁HA", "LL", "E", "LU", "J", "A", "H"] },
    { tokens: ["▁HA", "LL", "E", "LU", "Y", "A", "H"], score: 1.05 },
    { tokens: ["▁ALL", "E", "LU", "IA"], score: 1.05 },
  ],
}];
