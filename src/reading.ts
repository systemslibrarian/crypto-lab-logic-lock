import {
  readingEntries,
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import readingList from './reading.json';

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write). */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly catalogId: string | null;
  readonly checkedUtc: string;
  readonly officialSource?: string;
  readonly linkLabel?: string;
  readonly noDoiReason?: string;
  readonly note: string;
}

export const READING_LIST: readonly ReadingRecord[] = readingList;

/** The Scope & sources panel and the Challenge card also point at papers from inside their own
 * panels. They name each paper by its DOI (or official source) in the Further reading list, with
 * the short name the card's links show. */

const EPIC = '10.1109/DATE.2008.4484823';
const SAT = '10.1109/HST.2015.7140252';
const ANTI = '10.1007/978-3-662-53140-2_7';
const REMOVAL = '10.1109/TETC.2017.2740364';
const END = 'https://eprint.iacr.org/2019/796';
const SHORT_NAMES: Readonly<Record<string, string>> = {
  [EPIC]: 'Roy, Koushanfar and Markov (DATE 2008)',
  [SAT]: 'Subramanyan, Ray and Malik (HOST 2015)',
  [ANTI]: 'Xie and Srivastava (CHES 2016)',
  [REMOVAL]: 'Yasin, Mazumdar, Sinanoglu and Rajendran (IEEE TETC)',
  [END]: 'Engels, Hoffmann and Paar (ePrint 2019/796)',
};

const keyOf = (record: ReadingRecord): string => record.doi ?? record.officialSource ?? '';

function paperFromList(key: string): ReadingPaper {
  const record = READING_LIST.find((entry) => keyOf(entry) === key);
  const short = SHORT_NAMES[key];
  if (!record || !short) throw new Error(`An exhibit cites ${key}, which is not in src/reading.json.`);
  return {
    ...(record.doi ? { doi: record.doi } : { url: record.officialSource }),
    cite: record.citation.replace(/\.$/, ''),
    short,
    library: record.catalogId ?? key,
    checkedUtc: record.checkedUtc,
  };
}

/** Exhibit id (an element id on the page) to the Further reading entries its panel cites, with the
 * panel's own sentence. The same sentences, each after its exhibit label, make up those entries'
 * notes in src/reading.json. */
export const EXHIBIT_NOTES = {
  'panel-what': [
    { paper: EPIC, why: 'Proposes locking as one part of a scheme to end piracy of integrated circuits: every chip must be activated with a key that only the holder of the design rights can produce, so a foundry cannot sell extra working chips.' },
  ],
  'panel-lock': [
    { paper: EPIC, why: 'Section 4, combinational locking: XOR or XNOR key gates on chosen wires, the gate type picked from the key bit so that the right key leaves the circuit as it was; an XNOR may be replaced by an XOR and an inverter.' },
  ],
  'panel-attack': [
    { paper: SAT, why: 'Algorithm 1: two copies of the locked circuit with keys K1 and K2 and a shared input, a solver asked for an input on which they differ, and the activated chip’s answer on that input added as a constraint on both keys, until no such input is left.' },
  ],
  'panel-recover': [
    { paper: SAT, why: 'The theorem after Algorithm 1: when the loop ends, the key is in the equivalence class of correct keys. It computes the right function; nothing says it is the inserted key.' },
  ],
  'panel-point': [
    { paper: ANTI, why: 'Section 4: the Anti-SAT block, g of X XOR Kl1 AND the complement of g of X XOR Kl2, and Theorem 1, a lower bound on SAT-attack iterations of 2 to the n when g is an n-input AND. Exhibit 05 reaches it exactly.' },
    { paper: REMOVAL, why: 'Section 2.5 describes SARLock’s comparator and mask; section 3.3 finds a block’s output gate by the skews of its inputs; section 5.1 explains why SARLock falls to removal: the original circuit is left intact beside the block.' },
  ],
  'panel-limits': [
    { paper: REMOVAL, why: 'SAT-resistant locks leave structural traces: the signal probability skew attack finds and removes the Anti-SAT block from the netlist alone, with no working chip.' },
    { paper: END, why: 'Argues that the netlist-plus-queries attacker model is too weak for a malicious foundry, which can probe the key register of an activated chip or edit its masks, and that locking will most likely never be secure against such a foundry.' },
  ],
  challenge: [
    { paper: SAT, why: 'The loop the Challenge asks you to write, with a list of every key in place of the SAT solver: query an input on which two remaining keys disagree, keep the keys that match, stop when they all behave the same.' },
    { paper: REMOVAL, why: 'The SARLock construction of the second exercise, and the paper’s point that it can be beaten from the netlist rather than the chip.' },
  ],
} as const;

/** The exhibit names that head each note in the Further reading list. */
export const EXHIBIT_LABELS: Readonly<Record<keyof typeof EXHIBIT_NOTES, string>> = {
  'panel-what': 'What locking is',
  'panel-lock': 'c17 and its key gates',
  'panel-attack': 'The SAT attack',
  'panel-recover': 'The recovered key',
  'panel-point': 'Point functions',
  'panel-limits': 'Honest limits',
  challenge: 'Challenge',
};

const EXHIBIT_READING: ReadingData = {
  papers: Object.fromEntries(Object.keys(SHORT_NAMES).map((key) => [key, paperFromList(key)])),
  exhibits: EXHIBIT_NOTES,
  labels: EXHIBIT_LABELS,
};

export function withReading(id: keyof typeof EXHIBIT_NOTES, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(EXHIBIT_READING, id, card);
}

/** The papers the exhibits cite, each with its exhibit notes. */
export function readingSources() {
  return readingEntries(EXHIBIT_READING);
}
