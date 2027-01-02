from datetime import datetime
from typing import Annotated, Literal, Optional

from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CatalogModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


def capitalize_first(value: str) -> str:
    return value[:1].upper() + value[1:]


DisplayName = Annotated[str, AfterValidator(capitalize_first)]


class GenreLabel(CatalogModel):
    key: str
    label: str


class ReleaseMetadata(CatalogModel):
    release_id: int
    source_url: str
    fetched_at: datetime
    expires_at: datetime
    album: Optional[str]
    genres: list[str]
    styles: list[str]
    year: Optional[int]


class SongSummary(CatalogModel):
    song_id: str
    title: DisplayName
    artist: DisplayName
    album: Optional[str]
    genres: list[GenreLabel]
    duration_ms: int
    cover_url: Optional[str]
    enrichment: Optional[ReleaseMetadata] = None


class SongMedia(CatalogModel):
    kind: Literal["audio"]
    content_type: str
    url: str


class SubtitleCue(CatalogModel):
    id: str = Field(min_length=1)
    start_ms: int = Field(ge=0)
    end_ms: int = Field(gt=0)
    text: str = Field(min_length=1)


class SongDetail(SongSummary):
    media: SongMedia
    cues: list[SubtitleCue]
    word_clips: dict[str, list[Optional[str]]] = Field(
        description="Clip IDs by cue ID, one for each word of the cue in order. "
        "Empty until the clips are ready."
    )


class CatalogError(CatalogModel):
    detail: str


def validate_cues(cues: list[SubtitleCue], duration_ms: int) -> None:
    if not cues:
        raise ValueError("A published lesson requires timed subtitles")

    seen_ids = set()
    previous_start = 0
    for cue in cues:
        if cue.id in seen_ids:
            raise ValueError(f"Duplicate cue ID: {cue.id}")
        if not previous_start <= cue.start_ms < cue.end_ms <= duration_ms:
            raise ValueError(f"Invalid time range or order for cue {cue.id}")
        if not cue.text.strip():
            raise ValueError(f"Missing text for cue {cue.id}")

        seen_ids.add(cue.id)
        previous_start = cue.start_ms
