import pytest
from audio_practice.recording_details import (
    RecordingDetails,
    filename_details,
    recording_details,
)


@pytest.mark.parametrize(
    ("stem", "expected"),
    [
        (
            "Bones_-_Imagine_Dragons_(mp3.pm)",
            [
                RecordingDetails("Imagine Dragons", "Bones"),
                RecordingDetails("Bones", "Imagine Dragons"),
            ],
        ),
        (
            "Metallica_-_Enter_Sandman_Metallica_The_Black_Album_1991_(mp3.pm)",
            [RecordingDetails("Enter Sandman", "Metallica", "The Black Album")],
        ),
        (
            "the_futureheads_-_sun_goes_down_-_the_futureheads_(mp3.pm)",
            [RecordingDetails("sun goes down", "the futureheads")],
        ),
        (
            "Artist - Song - Album",
            [
                RecordingDetails("Song", "Artist", "Album"),
                RecordingDetails("Artist", "Song", "Album"),
            ],
        ),
        (
            "Queen - Killer Queen",
            [
                RecordingDetails("Killer Queen", "Queen"),
                RecordingDetails("Queen", "Killer Queen"),
            ],
        ),
        ("Song_(feat.Someone)", [RecordingDetails("Song (feat.Someone)")]),
        ("my-recording", [RecordingDetails("my-recording")]),
        ("(mp3.pm)", [RecordingDetails("(mp3.pm)")]),
    ],
)
def test_reads_details_from_file_names(stem, expected):
    assert filename_details(stem) == expected


@pytest.mark.parametrize(
    ("tags", "expected"),
    [
        (
            {"title": "Tagged", "artist": "Someone", "album": "Record"},
            RecordingDetails("Tagged", "Someone", "Record"),
        ),
        ({"title": "Bones"}, RecordingDetails("Bones", "Imagine Dragons")),
        ({"artist": "imagine dragons"}, RecordingDetails("Bones", "imagine dragons")),
        ({"title": "Unrelated"}, RecordingDetails("Unrelated")),
    ],
)
def test_tags_take_priority_over_the_file_name(tags, expected):
    assert recording_details("Bones_-_Imagine_Dragons_(mp3.pm)", tags) == [expected]
