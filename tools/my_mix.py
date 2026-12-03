#!/usr/bin/env python3
"""Build LessFun Radio's My Mix.

Drop your songs in ``docs/audio/my-mix/source/`` and run from the project root::

    python3 tools/my_mix.py

Every song is encoded to a 320 kbps, 44.1 kHz stereo MP3 with ffmpeg and
``libmp3lame``, then ``docs/audio/my-mix/playlist.json`` is rewritten for the
radio. Files that already sit in the mix folder are kept as they are, so an MP3 is
never encoded twice (that would only lose quality).

The site streams each MP3 with HTTP range requests, so phones and TVs never have to
download the whole library and My Mix works on any device.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MIX_DIR = ROOT / "docs" / "audio" / "my-mix"
SOURCE_DIR = MIX_DIR / "source"
AUDIO_SUFFIXES = {".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".flac", ".opus"}

TITLE_INDEX = re.compile(r"^\s*\d{1,3}[\s._-]+")


def tool(name: str) -> str | None:
    return shutil.which(name)


def title_for(path: Path) -> str:
    name = re.sub(r"\.[^.]+$", "", path.name)
    name = TITLE_INDEX.sub("", name)
    name = re.sub(r"[_]+", " ", name)
    return re.sub(r"\s+", " ", name).strip() or "Untitled"


def duration_ms(path: Path) -> int:
    ffprobe = tool("ffprobe")
    if not ffprobe:
        return 0
    try:
        out = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries", "format=duration",
             "-of", "default=nw=1:nk=1", str(path)],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        return int(round(float(out) * 1000)) if out else 0
    except (ValueError, subprocess.CalledProcessError):
        return 0


def encode(src: Path, dst: Path) -> None:
    ffmpeg = tool("ffmpeg")
    if not ffmpeg:
        sys.exit(
            "ffmpeg is needed to make 320 kbps MP3s.\n"
            "  macOS:  brew install ffmpeg\n"
            "  Debian: sudo apt install ffmpeg\n"
            "Then run this script again."
        )
    print(f"  {src.name}  ->  {dst.name}")
    subprocess.run(
        [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
         "-i", str(src), "-map", "0:a:0", "-vn", "-map_metadata", "-1",
         "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", "44100", "-ac", "2",
         "-metadata", f"title={title_for(src)}",
         "-metadata", "artist=My Mix",
         "-metadata", "album=LessFun Radio · My Mix",
         str(dst)],
        check=True,
    )


def main() -> None:
    MIX_DIR.mkdir(parents=True, exist_ok=True)
    SOURCE_DIR.mkdir(exist_ok=True)

    candidates = sorted(
        [p for p in SOURCE_DIR.iterdir() if p.is_file() and p.suffix.lower() in AUDIO_SUFFIXES]
        + [p for p in MIX_DIR.iterdir() if p.is_file() and p.suffix.lower() in AUDIO_SUFFIXES]
    )
    if not candidates:
        print(f"Drop your songs in {SOURCE_DIR.relative_to(ROOT)} and run this again.")
        return

    tracks, seen = [], set()
    for src in candidates:
        stem = src.stem.lower()
        if stem in seen:
            continue
        seen.add(stem)
        dst = MIX_DIR / f"{src.stem}.mp3"
        if src.suffix.lower() == ".mp3":
            if src.resolve() != dst.resolve():
                shutil.copyfile(src, dst)
        else:
            encode(src, dst)
        tracks.append({
            "file": dst.name,
            "title": title_for(src),
            "artist": "My Mix",
            "duration": duration_ms(dst),
        })

    playlist = {
        "name": "My Mix",
        "quality": "320 kbps MP3 · 44.1 kHz stereo",
        "tracks": tracks,
    }
    (MIX_DIR / "playlist.json").write_text(
        json.dumps(playlist, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"\n{len(tracks)} song{'s' if len(tracks) != 1 else ''} · 320 kbps MP3")
    print(f"Playlist: {(MIX_DIR / 'playlist.json').relative_to(ROOT)}")
    print("Commit and push docs/audio/my-mix/ to put the mix on the radio.")


if __name__ == "__main__":
    main()
