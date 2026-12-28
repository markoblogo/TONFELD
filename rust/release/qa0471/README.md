# 0.47.1 · Browser single podcast episode

For Podcast.ru episodes hosted as public Mave MP3 files paste a single https://podcast.ru/e/SLUG address. The exact slug and restricted Mave storage URL are checked before download. MP3 retains the original. M4A uses AAC at 160 kbps.

Paste a public https://music.youtube.com/podcast/VIDEO_ID link in the address bar. Select ↓ Link, then M4A or MP3. Downloads shows the result. A list or share parameter never selects another item. Standard YouTube watch URLs retain their video flow. The Music web page may be unavailable even when the link shape is valid. No account session is supplied to the extractor.

The episode ID maps to one watch ID as in [ytmusicapi get_episode](https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/mixins/podcasts.py). Use the existing [yt-dlp audio postprocessor](https://github.com/yt-dlp/yt-dlp#post-processing-options) and bundled FFmpeg. Prefer an M4A audio source. Require an exact ID, verified source, a single output file and one positive-duration AAC or MP3 audio stream. Reuse normal download limits, receipts and destination controls.

Run `node rust/release/qa0471/podcast.cjs /path/to/assembled-kit` for offline regression checks. The local candidate was staged on 626. Release stamps remain unchanged until packaging.

Short acceptance used the public spoken episode TS3Ovvk3VAA. A test-only extractor argument limited each download to seconds 180–183. Both formats decoded, with one 44.1 kHz track each. The 890×520 renderer test used a stubbed host transport and verified both buttons through Desktop.command. Native GUI installation and full episode downloads are separate checks.
