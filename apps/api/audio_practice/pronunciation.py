import re
import unicodedata
from typing import Any, Callable

# Keep the breaks equal to splitPhrase in apps/web/src/practice/models/word-match.ts.
# The app finds the clip of a word by its position in the phrase.
SPACES = (
    "\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a"
    "\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff"
)
SPACE = re.compile(f"[{SPACES}]")
PART = re.compile(f"[^{SPACES}\\u2010-\\u2015-]+")
PUNCTUATION = re.compile(r'[;:,.!?—…"()“”❓]')
STRONG_VOWEL = re.compile("[AIOWYaeiouæɑɔɛɜɪʊʌ]")

G2P = Callable[..., tuple[str, list[Any]]]


def word_spans(phrase: str) -> list[tuple[int, int]]:
    """Find the words of a phrase. Parts without letters or numbers are not words."""
    return [
        match.span()
        for match in PART.finditer(phrase)
        if any(
            unicodedata.category(character)[0] in "LN"
            for character in unicodedata.normalize("NFKC", match.group())
        )
    ]


def stressed(phonemes: str) -> str:
    """Stress a word that is weak inside a phrase, because the clip says it alone."""
    if "ˈ" in phonemes:
        return phonemes

    if "ˌ" in phonemes:
        return phonemes.replace("ˌ", "ˈ", 1)

    return STRONG_VOWEL.sub(lambda vowel: "ˈ" + vowel.group(), phonemes, count=1)


def join_phonemes(tokens: list[Any]) -> str:
    """Join the sounds of one word without punctuation."""
    phonemes = "".join((token.phonemes or "") + token.whitespace for token in tokens)
    return stressed(" ".join(PUNCTUATION.sub("", phonemes).split()))


def plain_sounds(phonemes: str) -> str:
    return re.sub("[ˈˌ ]", "", phonemes)


def pronounce_part(g2p: G2P, part: str, whole: str) -> str:
    """Pronounce a part of a compound. Skip a part that sounds different in it."""
    phonemes = join_phonemes(g2p(part, preprocess=False)[1])
    return phonemes if plain_sounds(phonemes) in plain_sounds(whole) else ""


def pronounce_words(g2p: G2P, phrase: str) -> list[str]:
    """Give the sounds of each word as the phrase uses it. Unknown words are empty."""
    text = SPACE.sub(" ", phrase)
    start = len(text) - len(text.lstrip())
    whole, tokens = g2p(text[start:], preprocess=False)
    # The library can drop characters, such as quotes. Positions are then unknown.
    aligned = "".join(token.text + token.whitespace for token in tokens) == text[start:]
    placed = []
    for token in tokens:
        placed.append((start, start + len(token.text), token))
        start += len(token.text) + len(token.whitespace)

    words = []
    for first, last in word_spans(text):
        inside = [item for item in placed if item[0] < last and item[1] > first]
        # One token can cover several words, such as the two words of well-known.
        if aligned and all(first <= left and right <= last for left, right, _ in inside):
            words.append(join_phonemes([token for _, _, token in inside]))
        else:
            words.append(pronounce_part(g2p, text[first:last], whole))

    return words


def load_g2p() -> G2P:
    """Load the English dictionary. Espeak reads the words that it does not contain."""
    from misaki import en, espeak

    return en.G2P(fallback=espeak.EspeakFallback(british=False), unk="")
