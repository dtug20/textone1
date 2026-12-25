import test from "node:test";
import assert from "node:assert/strict";
import { parseBuffer } from "music-metadata";
import {
    encodeMonoPcm16Wav,
    parseWavDurationSeconds,
    RECORDED_WAV_SAMPLE_RATE,
} from "../../src/lib/audio-wav.ts";
import { isVoicePackWav } from "../../src/lib/voice-packs.ts";

test("encodeMonoPcm16Wav produces valid 24kHz mono PCM16 WAV accepted by music-metadata and isVoicePackWav", async () => {
    const durationSec = 12.5;
    const samples = new Float32Array(Math.round(durationSec * RECORDED_WAV_SAMPLE_RATE));
    for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.sin((2 * Math.PI * 440 * i) / RECORDED_WAV_SAMPLE_RATE) * 0.5;
    }

    const wavBuffer = encodeMonoPcm16Wav(samples, RECORDED_WAV_SAMPLE_RATE);
    const bytes = new Uint8Array(wavBuffer);

    // 12.5s @ 24kHz mono PCM16 should be ~600KB (well under Vercel's 4.5MB payload limit)
    assert.equal(bytes.byteLength, 44 + samples.length * 2);
    assert.ok(bytes.byteLength < 700_000);
    assert.equal(isVoicePackWav(Buffer.from(wavBuffer)), true);

    const parsedFallback = parseWavDurationSeconds(bytes);
    assert.ok(parsedFallback !== null);
    assert.ok(Math.abs(parsedFallback - durationSec) < 0.001);

    const metadata = await parseBuffer(bytes, { mimeType: "audio/wav" }, { duration: true });
    assert.ok(metadata.format.duration !== undefined);
    assert.ok(Math.abs(metadata.format.duration - durationSec) < 0.001);
});

test("parseWavDurationSeconds handles streaming WAV header (0xFFFFFFFF data size)", () => {
    const samples = new Float32Array(11 * RECORDED_WAV_SAMPLE_RATE);
    const wavBuffer = encodeMonoPcm16Wav(samples, RECORDED_WAV_SAMPLE_RATE);
    const view = new DataView(wavBuffer);
    view.setUint32(4, 0xffffffff, true);
    view.setUint32(40, 0xffffffff, true);

    const duration = parseWavDurationSeconds(new Uint8Array(wavBuffer));
    assert.ok(duration !== null);
    assert.ok(Math.abs(duration - 11) < 0.001);
});

test("parseWavDurationSeconds rejects empty or non-WAV buffers", () => {
    assert.equal(parseWavDurationSeconds(new Uint8Array(0)), null);
    assert.equal(parseWavDurationSeconds(new Uint8Array(44)), null);
    assert.equal(parseWavDurationSeconds(Buffer.from("not a wav file at all")), null);
});
