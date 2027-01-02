import { describe, expect, it } from 'vitest';
import { markMatchedWords, matchWords } from './word-match';

/** Describe each result in a short form for comparison. */
function describeMatch(expected: string, heard: string): string[] {
  return matchWords(expected, heard).map((word) =>
    [word.kind, word.expected, word.heard].filter(Boolean).join(' '),
  );
}

describe('matchWords', () => {
  it('ignores case, punctuation, line breaks and apostrophe style', () => {
    const results = matchWords(
      'I’ll meet you,\nby the well-lit station.',
      "I'LL MEET YOU BY THE WELL LIT STATION",
    );

    expect(results.every(({ kind }) => kind === 'match')).toBe(true);
    expect(results).toHaveLength(8);
  });

  it('labels missing, unexpected and different words', () => {
    expect(describeMatch('We have time', 'we time')).toEqual([
      'match We we',
      'missing have',
      'match time time',
    ]);
    expect(describeMatch('We have time', 'we have more time')).toEqual([
      'match We we',
      'match have have',
      'unexpected more',
      'match time time',
    ]);
    expect(describeMatch('We have time', 'we had time')).toEqual([
      'match We we',
      'different have had',
      'match time time',
    ]);
  });

  it('keeps later matches aligned after a missing first word', () => {
    expect(describeMatch('The morning train is waiting.', 'morning train is waiting')).toEqual([
      'missing The',
      'match morning morning',
      'match train train',
      'match is is',
      'match waiting waiting',
    ]);
  });

  it('credits a spoken word next to an extra and a missing word', () => {
    expect(describeMatch('Wait by the station', 'wait now by station')).toEqual([
      'match Wait wait',
      'unexpected now',
      'match by by',
      'missing the',
      'match station station',
    ]);
  });

  it('treats split words as one word', () => {
    expect(describeMatch('to the city tonight', 'to the city town night')).toEqual([
      'match to to',
      'match the the',
      'match city city',
      'different tonight town night',
    ]);
    expect(describeMatch('Go in to town tonight', 'go into town to night')).toEqual([
      'match Go go',
      'match in into',
      'match to into',
      'match town town',
      'match tonight to night',
    ]);
  });

  it('keeps an extra word apart from a word that was heard correctly', () => {
    expect(describeMatch('the station', 'the a station')).toEqual([
      'match the the',
      'unexpected a',
      'match station station',
    ]);
    expect(describeMatch('a cat', 'cat')).toEqual(['missing a', 'match cat cat']);
  });

  it('credits the intact part of a merged token with a spelling difference', () => {
    expect(describeMatch('The reaper takes', 'the repertakes')).toEqual([
      'match The the',
      'different reaper reper',
      'match takes takes',
    ]);
    expect(describeMatch('morning train', 'morningbrain')).toEqual([
      'match morning morning',
      'different train brain',
    ]);
    expect(
      matchWords('red train', 'redplane')
        .map(({ kind }) => kind)
        .sort(),
    ).toEqual(['different', 'missing']);
  });

  it('marks every word as missing when nothing was heard', () => {
    expect(describeMatch('Watch it', '')).toEqual(['missing Watch', 'missing it']);
  });
});

describe('markMatchedWords', () => {
  /** List the marked words after the learner has said part of a phrase. */
  function markedWords(phrase: string, heard: string): string[] {
    return markMatchedWords(phrase, matchWords(phrase, heard))
      .filter(({ matched }) => matched)
      .map(({ text }) => text);
  }

  it('marks the words heard so far', () => {
    expect(markedWords('The train and the bus.', 'the')).toEqual(['The']);
    expect(markedWords('The train and the bus.', 'the train and')).toEqual(['The', 'train', 'and']);
    expect(markedWords('The train and the bus.', '')).toEqual([]);
  });

  it('keeps marks in place around dashes, extra words and missing words', () => {
    const phrase = 'Wait – by the well-lit\nstation.';

    expect(markedWords(phrase, 'wait now by well lit station')).toEqual([
      'Wait',
      'by',
      'well',
      'lit',
      'station.',
    ]);
    expect(
      markMatchedWords(phrase, [])
        .map(({ text }) => text)
        .join(''),
    ).toBe(phrase);
  });

  it('marks the letters of a similar word and none of an unrelated word', () => {
    const similar = markMatchedWords('waiting', matchWords('waiting', 'waited'));
    const unrelated = markMatchedWords('waiting', matchWords('waiting', 'blue'));

    expect(similar[0].letters).toEqual([
      { text: 'wait', matched: true },
      { text: 'ing', matched: false },
    ]);
    expect(unrelated[0].letters).toBeUndefined();
  });
});
