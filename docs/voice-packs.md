# Local voice packs (first release)

TexTone now separates a shared Viterbox model from downloadable WAV voice references. The first release supports Vietnamese WAV references only. The web does not redistribute model weights; the local installer downloads the pinned model from its upstream repository once.

## Publish

1. Create a Vietnamese WAV voice in `/voices` while signed in. Voices created before creator tracking was added cannot be published through this flow.
2. Open `/voice-packs/publish`, explicitly choose the recording license, fill in the credit line for CC BY or CC BY-NC, and confirm the speaker's permission to share. Source voices with known non-WAV format are excluded; older eligible voices with unknown format are checked at publication.
3. Optionally upload a separate CLI-generated WAV (0.5–20 seconds and at most 1 MB) using the sentence “Xin chào. Đây là bản thử giọng đọc.” and the same voice. The page labels this audio as publisher-supplied; the server does not generate or verify its spoken content. For example, on a machine where the same source voice is already imported: `python voice_packs.py synth LOCAL_PACK_ID --text "Xin chào. Đây là bản thử giọng đọc." --output demo.wav`.
4. The server makes independent R2 copies, computes SHA-256 for the reference, and publishes a manifest. Retrying publication of the same source voice returns the existing pack without changing its license or audio. Deleting the private source does not remove the published copy.
5. The owner can remove the pack from the library. Removal blocks new downloads; it cannot revoke copies already downloaded.

The Viterbox code used by this prototype is licensed CC BY-NC 4.0. A voice recording's license does not override the model license. Check upstream model and checkpoint terms before distributing or using them.

## Reports and staging

Signed-in visitors can file one report per pack without joining an organization. Set the server-only `VOICE_PACK_MODERATOR_USER_IDS` environment variable to a comma-separated list of Clerk user IDs. Those accounts can review `/voice-packs/moderation`, dismiss reports or hide the pack and its duplicates from the same source voice. A moderation hide blocks that source voice from being republished. It does not recall copies already downloaded or erase the retained R2 objects. Ordinary organization admins are not global moderators.

On staging, apply the migrations, configure at least one moderator, and use an authorized sample WAV and a separate demo WAV. Check that submitting twice returns the same pack, an anonymous visitor can play both WAVs and download the manifest, a second signed-in account can report, and hiding makes the detail, manifest, and both WAV URLs unavailable.

For the API portion, run `node scripts/ops/smoke-voice-packs.mjs` with these environment variables set in your shell:

- `VOICE_PACK_STAGING_ORIGIN`: the isolated staging origin using its own database and bucket.
- `VOICE_PACK_STAGING_VOICE_ID`: a fresh Vietnamese WAV test voice owned by the publisher. Use a disposable fixture, not an already published pack.
- `VOICE_PACK_SMOKE_OWNER_TOKEN`, `VOICE_PACK_SMOKE_REPORTER_TOKEN`, and `VOICE_PACK_SMOKE_MODERATOR_TOKEN`: short-lived Clerk session tokens for three test accounts. The publisher must have the owning organization active; the moderator must be allowlisted. Keep tokens out of logs and Git.

The script attaches a synthetic WAV tone, verifies anonymous download and byte-range playback, and checks that moderation blocks access and republishing. It leaves the test pack hidden for inspection and does not change the original test voice. It does not evaluate how the voice sounds; check the public page and media controls separately with a permitted spoken sample.

## Install and synthesize

### Keep a recording private on your own computer

With the Viterbox dependencies installed in the Python environment, import a WAV without using the web or R2:

```sh
python voice_packs.py import-local "C:\\Users\\Admin\\Downloads\\recording.WAV" --name "My voice"
python voice_packs.py synth LOCAL_PACK_ID --text "Xin chào. Đây là bản thử giọng đọc." --output hello.wav
```

The import command prints `LOCAL_PACK_ID`. It makes a private copy under `TEXTONE_HOME/voices`, converts it to mono 24 kHz, and checks its hash before synthesis. Reimporting the same source WAV reuses its ID. The source file is left untouched. The default `--device auto` uses CUDA only when the GPU has at least 8 GiB total and 5 GiB free; otherwise it uses CPU. `--device cuda` or `--device cpu` overrides this choice. No audio is uploaded by these commands.

Download `voice_packs.py` from the voice pack detail page (or `/voice_packs.py`). Requires Python 3.10+, Git, enough local disk space, and a runtime supported by Viterbox. CUDA is recommended. Install `huggingface_hub` first:

```sh
python -m pip install huggingface_hub
python voice_packs.py install https://YOUR_TEXTONE_HOST/api/voice-packs/PACK_ID/manifest
```

The installer clones the pinned Viterbox source and downloads its pinned checkpoint. To synthesize, install the pinned code's dependencies into the same Python environment:

```sh
python -m pip install -r ~/.textone/models/viterbox-6ddcc1430e2c/code/requirements.txt
python -m pip install -e ~/.textone/models/viterbox-6ddcc1430e2c/code
python voice_packs.py synth PACK_ID --text "Xin chào!" --output hello.wav
```

On Windows, use the equivalent path under `%USERPROFILE%\.textone`. Set `TEXTONE_HOME` to choose another cache root. A second pack for the same model skips the model download. `synth` uses only cached files, checks the WAV hash, and sets Hugging Face offline mode. It generates each sentence separately and adds a 650 ms pause at periods, question marks, or exclamation marks. Use `--pause-ms 400` (0–2000) to change the pause without stretching the generated audio.

For slightly slower speech, add `--speech-rate 0.92` to `synth`. Rates from `0.8` to `1.0` are supported; `1.0` is the unchanged default and does not require FFmpeg. Slower rates require `ffmpeg` on `PATH` and use its pitch-preserving tempo filter on each spoken segment before adding the requested pause.

The first release uses a manifest and a WAV file, rather than a ZIP. This allows the installer to cache the model and voice separately and verify each download. The browser also provides direct downloads of both files.

## Data and compatibility

`schemaVersion: 1` manifests pin the Viterbox source revision and checkpoint revision. A future engine or revision needs its own installer adapter and compatibility test. Do not treat an embedding or adapter for one engine as portable to another engine.

The existing `/voices` page and TTS endpoints still serve organization voices. Public packs are separate copies and are intended for local use.
