import re
from typing import Optional

from .contracts import SubtitleCue, validate_cues

SRT_MAX_BYTES = 256 * 1024

TIMING = re.compile(
    r"(\d{2,6}:[0-5]\d:[0-5]\d,\d{3})[ \t]+-->[ \t]+(\d{2,6}:[0-5]\d:[0-5]\d,\d{3})"
)
CUE_ID = re.compile(r"[1-9][0-9]{0,8}")


class SubtitleError(ValueError):
    def __init__(self, message: str, cue_number: Optional[int] = None):
        super().__init__(message)
        self.cue_number = cue_number


def milliseconds(timestamp: str) -> int:
    hours, minutes, seconds, fraction = (
        int(part) for part in re.split(r"[:,]", timestamp)
    )
    return ((hours * 60 + minutes) * 60 + seconds) * 1000 + fraction


def parse_srt(data: bytes, duration_ms: int) -> list[SubtitleCue]:
    try:
        text = (
            data.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n").strip()
        )
    except UnicodeDecodeError as error:
        raise SubtitleError("Save the SRT as UTF-8.") from error

    if not text:
        raise SubtitleError("Include at least one timed cue.")

    cues = []
    previous_number = 0
    previous_start = 0
    for index, block in enumerate(re.split(r"\n[ \t]*\n", text), start=1):
        lines = block.splitlines()
        if not CUE_ID.fullmatch(lines[0].strip()):
            raise SubtitleError("Enter a cue number on the first line.", index)
        number = int(lines[0])
        timing = TIMING.fullmatch(lines[1].strip()) if len(lines) > 1 else None
        if timing is None:
            raise SubtitleError("Use a start and end time in SRT format.", number)
        if number <= previous_number:
            raise SubtitleError("Put cue numbers in increasing order.", number)

        start, end = (milliseconds(timestamp) for timestamp in timing.groups())
        if start < previous_start:
            raise SubtitleError("Put cues in start time order.", number)
        if not start < end <= duration_ms:
            raise SubtitleError("Set the cue times within the recording.", number)

        phrase = "\n".join(lines[2:]).strip()
        if not phrase:
            raise SubtitleError("Enter the phrase for this cue.", number)

        cues.append(
            SubtitleCue(id=str(number), start_ms=start, end_ms=end, text=phrase)
        )
        previous_start = start
        previous_number = number

    validate_cues(cues, duration_ms)
    return cues


def srt_timestamp(offset_ms: int) -> str:
    seconds, milliseconds = divmod(offset_ms, 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02},{milliseconds:03}"
