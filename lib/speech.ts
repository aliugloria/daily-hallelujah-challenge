const spelling = String.raw`h?a+[\s-]*l+[\s-]*[ae]+[\s-]*l+[\s-]*(?:oo|u|o)+[\s-]*[jyi]+[\s-]*a+h*`;
const wordCharacter = String.raw`[\p{L}\p{M}\p{N}_]`;
const endsInWord = new RegExp(`${wordCharacter}$`, "u");
const startsWithWord = new RegExp(`^${wordCharacter}`, "u");
const spellings = new RegExp(spelling, "gu");

export function countHallelujahs(transcript: string) {
  const text = transcript.toLowerCase();
  let count = 0;
  let start = 0;
  let end = 0;
  let group = 0;

  function finishGroup() {
    if (group && !endsInWord.test(text.slice(0, start)) && !startsWithWord.test(text.slice(end))) {
      count += group;
    }
  }

  for (const match of text.matchAll(spellings)) {
    if (match.index !== end || !group) {
      finishGroup();
      start = match.index;
      group = 0;
    }
    end = match.index + match[0].length;
    group++;
  }
  finishGroup();
  return count;
}

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length?: number;
  readonly [index: number]: { readonly transcript: string } | undefined;
}

export interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}

function countResults(results: RecognitionResult[], cumulative: boolean) {
  const kept: { text: string; count: number }[] = [];
  for (const result of results) {
    const text = (result[0]?.transcript ?? "").trim().toLowerCase();
    const previous = kept.at(-1);
    // Some Android recognizers send growing transcripts in new result slots.
    // Identical adjacent phrases can be separate, intentional repetitions.
    if (cumulative && previous?.text && text.startsWith(previous.text + " ")) kept.pop();

    let count = 0;
    for (let index = 0; index < (result.length ?? 1); index++) {
      count = Math.max(count, countHallelujahs(result[index]?.transcript ?? ""));
    }
    kept.push({ text, count });
  }
  return kept.reduce((total, result) => total + result.count, 0);
}

export function createSpeechCounter({ cumulative = false } = {}) {
  let confirmed = 0;

  return ({ results }: RecognitionEvent) => {
    const snapshot = Array.from(results);
    const finalCount = countResults(snapshot.filter((result) => result.isFinal), cumulative);
    const added = Math.max(0, finalCount - confirmed);
    confirmed += added;
    const pending = Math.max(0, countResults(snapshot, cumulative) - confirmed);
    return { added, pending };
  };
}

export interface SpeechRecognizer {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onaudiostart?: (() => void) | null;
  onaudioend?: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
}

export function speechRecognitionConstructor() {
  const browser = window as Window & {
    SpeechRecognition?: new () => SpeechRecognizer;
    webkitSpeechRecognition?: new () => SpeechRecognizer;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}
