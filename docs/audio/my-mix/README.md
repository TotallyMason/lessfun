# LessFun Radio · My Mix

Your own songs, streamed from the site. Phones, tablets and TVs stream each
track on demand, so nothing has to download the whole library.

## No list to maintain

Drop songs anywhere in this folder and they are found automatically — there is no
playlist to edit. Songs placed elsewhere in `docs/audio/` are picked up too; the
short game sound effects (crash, engine, wind and similar) are skipped. The radio discovers the folder from the
repository the first time My Mix is opened (and retries if you tap the station
again).

## Optional: 320 kbps MP3

Files are played in whatever format they arrive in. To turn them into 320 kbps /
44.1 kHz stereo MP3s with tidy titles, put the originals in `source/` and run:

```sh
python3 tools/my_mix.py
```

Then commit and push `docs/audio/my-mix/`. An MP3 is never encoded twice, and
the script only rewrites `playlist.json` as optional metadata — the radio still
finds songs without it.

## Playback

Open **Radio → My Mix**. Tracks play in a shuffled loop and the same song never
plays twice in a row (or again until the rest of the mix has played). Use the
next button or the phone lock-screen controls to skip.
