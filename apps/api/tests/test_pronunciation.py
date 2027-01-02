from types import SimpleNamespace

import pytest
from audio_practice.pronunciation import pronounce_words, stressed, word_spans


def dictionary(*phrases):
    """Return fixed tokens of text, space, and sounds for each phrase."""
    known = {
        "".join(text + space for text, space, _ in tokens): tokens
        for tokens in phrases
    }

    def g2p(text, preprocess):
        assert preprocess is False
        tokens = [
            SimpleNamespace(text=word, whitespace=space, phonemes=sounds)
            for word, space, sounds in known[text]
        ]
        return "".join(sounds + space for _, space, sounds in known[text]), tokens

    return g2p


# The web test "ignores case, punctuation, line breaks and apostrophe style"
# expects the same number of words for the first phrase.
@pytest.mark.parametrize(
    ("phrase", "words"),
    [
        (
            "I’ll meet you,\nby the well-lit station.",
            ["I’ll", "meet", "you,", "by", "the", "well", "lit", "station."],
        ),
        ("lives (ooh)", ["lives", "(ooh)"]),
        ("Wait — … 24/7\u00a0♪ café", ["Wait", "24/7", "café"]),
    ],
)
def test_finds_the_words_that_the_app_shows(phrase, words):
    assert [phrase[start:end] for start, end in word_spans(phrase)] == words


def test_uses_the_pronunciation_of_the_phrase():
    g2p = dictionary(
        [
            ("He", " ", "hi"),
            ("lives", "", "lˈɪvz"),
            (",", " ", ","),
            ("a", " ", "ɐ"),
            ("thousand", " ", "θˈWzᵊnd"),
            ("lives", "", "lˈIvz"),
            (".", "", "."),
        ]
    )

    assert pronounce_words(g2p, " He lives,\na thousand lives.") == [
        "hˈi",
        "lˈɪvz",
        "ɐ",
        "θˈWzᵊnd",
        "lˈIvz",
    ]


def test_says_compound_parts_only_when_they_sound_the_same():
    g2p = dictionary(
        [("well-known", " ", "wˌɛlnˈOn"), ("re-read", "", "ɹˌiɹˈid")],
        [("well", "", "wˈɛl")],
        [("known", "", "nˈOn")],
        [("re", "", "ɹˈA")],
        [("read", "", "ɹˈid")],
    )

    assert pronounce_words(g2p, "well-known re-read") == ["wˈɛl", "nˈOn", "", "ɹˈid"]


def test_an_unknown_word_has_no_sounds():
    assert pronounce_words(dictionary([("xq", "", "")]), "xq") == [""]


@pytest.mark.parametrize(
    ("weak", "clear"),
    [("wɪl", "wˈɪl"), ("ˌI", "ˈI"), ("lˈIvz", "lˈIvz"), ("ɐ", "ɐ"), ("ðə", "ðə")],
)
def test_stresses_weak_words_but_keeps_short_forms(weak, clear):
    assert stressed(weak) == clear
