from audio_practice.contracts import SongSummary


def test_song_names_start_with_a_capital_letter():
    song = SongSummary(
        song_id="example",
        title="sun goes down",
        artist="the futureheads",
        album=None,
        genres=[],
        duration_ms=1000,
        cover_url=None,
    )

    assert (song.title, song.artist) == ("Sun goes down", "The futureheads")
