const spellings = new Set(["hallelujah", "halleluyah", "alleluia"]);

export function countHallelujahs(transcript: string) {
  const words = transcript.toLowerCase().match(/[\p{L}\p{M}\p{N}_]+/gu) ?? [];
  return words.filter((word) => spellings.has(word)).length;
}

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly [index: number]: { readonly transcript: string } | undefined;
}

export interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}

export function createSpeechCounter() {
  const committed = new Set<number>();

  return ({ resultIndex, results }: RecognitionEvent) => {
    let added = 0;
    let pending = 0;
    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      if (result.isFinal && (index < resultIndex || committed.has(index))) continue;

      const matches = countHallelujahs(result[0]?.transcript ?? "");
      if (result.isFinal) {
        committed.add(index);
        added += matches;
      } else {
        pending += matches;
      }
    }
    return { added, pending };
  };
}

export interface SpeechRecognizer {
  continuous: boolean;
  interimResults: boolean;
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
