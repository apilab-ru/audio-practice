const MAX_DIFFERENCE = 0.5;

export interface LetterPart {
  text: string;
  matched: boolean;
}

export interface LetterMatch {
  expected: LetterPart[];
  heard: LetterPart[];
}

/** Drop the differences that a listener cannot hear. Punctuation alone has an empty key. */
export function soundKey(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Measure how much two words differ, from 0 for equal to 1 for unrelated. */
export function measureDifference(first: string, second: string): number {
  let previous = Array.from({ length: second.length + 1 }, (_, column) => column);

  for (let row = 1; row <= first.length; row++) {
    const current = [row];

    for (let column = 1; column <= second.length; column++) {
      current.push(
        Math.min(
          previous[column] + 1,
          current[column - 1] + 1,
          previous[column - 1] + (first[row - 1] === second[column - 1] ? 0 : 1),
        ),
      );
    }

    previous = current;
  }

  return previous[second.length] / Math.max(first.length, second.length, 1);
}

/** Check whether two words are close enough to compare letter by letter. */
export function areSimilar(difference: number): boolean {
  return difference <= MAX_DIFFERENCE;
}

/** Pair the letters that both words contain in the same order, starting from the left. */
function pairLetters(first: string[], second: string[]): [number, number][] {
  const lengths = Array.from({ length: first.length + 1 }, () =>
    new Array<number>(second.length + 1).fill(0),
  );

  for (let row = first.length - 1; row >= 0; row--) {
    for (let column = second.length - 1; column >= 0; column--) {
      lengths[row][column] =
        first[row] === second[column]
          ? lengths[row + 1][column + 1] + 1
          : Math.max(lengths[row + 1][column], lengths[row][column + 1]);
    }
  }

  const pairs: [number, number][] = [];
  let row = 0;
  let column = 0;

  while (row < first.length && column < second.length) {
    if (first[row] === second[column]) {
      pairs.push([row++, column++]);
    } else if (lengths[row + 1][column] >= lengths[row][column + 1]) {
      row++;
    } else {
      column++;
    }
  }

  return pairs;
}

/** Count the places where the paired letters are not next to each other. */
function countBreaks(pairs: [number, number][]): number {
  return pairs.filter(([row, column], index) => {
    const before = pairs[index - 1];

    return before && (row !== before[0] + 1 || column !== before[1] + 1);
  }).length;
}

/** Join neighbouring letters with the same result. Punctuation never counts as an error. */
function joinLetters(letters: string[], paired: Set<number>): LetterPart[] {
  const parts: LetterPart[] = [];
  let position = 0;

  for (const letter of letters) {
    const matched = !soundKey(letter) || paired.has(position);
    const last = parts.at(-1);

    if (soundKey(letter)) position++;

    if (last?.matched === matched) {
      last.text += letter;
    } else {
      parts.push({ text: letter, matched });
    }
  }

  return parts;
}

/** Show which letters of two similar words agree. Return nothing for unrelated words. */
export function matchLetters(expected: string, heard: string): LetterMatch | undefined {
  if (!areSimilar(measureDifference(soundKey(expected), soundKey(heard)))) return undefined;

  const [expectedLetters, heardLetters] = [Array.from(expected), Array.from(heard)];
  const first = expectedLetters.map(soundKey).filter(Boolean);
  const second = heardLetters.map(soundKey).filter(Boolean);
  const fromLeft = pairLetters(first, second);
  const fromRight = pairLetters([...first].reverse(), [...second].reverse())
    .map(([row, column]): [number, number] => [first.length - 1 - row, second.length - 1 - column])
    .reverse();
  // Prefer the pairing that keeps longer runs of letters together.
  const pairs = countBreaks(fromRight) < countBreaks(fromLeft) ? fromRight : fromLeft;

  return {
    expected: joinLetters(expectedLetters, new Set(pairs.map(([row]) => row))),
    heard: joinLetters(heardLetters, new Set(pairs.map(([, column]) => column))),
  };
}
