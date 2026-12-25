/**
 * Deterministic PCM16 mono WAV encoding and RIFF/WAVE duration parsing.
 * Shared by the browser voice recorder and the voice upload API route.
 */

export const RECORDED_WAV_SAMPLE_RATE = 24_000;

function writeAscii(view: DataView, offset: number, text: string) {
    for (let i = 0; i < text.length; i++) {
        view.setUint8(offset + i, text.charCodeAt(i));
    }
}

export function encodeMonoPcm16Wav(
    samples: Float32Array,
    sampleRate: number,
): ArrayBuffer {
    const numSamples = samples.length;
    const dataBytes = numSamples * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);

    writeAscii(view, 0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeAscii(view, 8, "WAVE");

    writeAscii(view, 12, "fmt ");
    view.setUint32(16, 16, true); // PCM fmt chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byteRate = sampleRate * channels * 2
    view.setUint16(32, 2, true); // blockAlign = channels * 2
    view.setUint16(34, 16, true); // bitsPerSample

    writeAscii(view, 36, "data");
    view.setUint32(40, dataBytes, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
        const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
        view.setInt16(
            offset,
            clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff),
            true,
        );
        offset += 2;
    }

    return buffer;
}

/**
 * Parse duration (in seconds) from a RIFF/WAVE header by scanning `fmt ` and `data` chunks.
 * Returns null if the buffer is not a valid WAV or lacks a valid byte rate / data size.
 */
export function parseWavDurationSeconds(bytes: Uint8Array): number | null {
    if (bytes.byteLength < 44) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    const tag = (offset: number) =>
        String.fromCharCode(
            view.getUint8(offset),
            view.getUint8(offset + 1),
            view.getUint8(offset + 2),
            view.getUint8(offset + 3),
        );

    if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;

    let byteRate = 0;
    let dataSize: number | null = null;
    let offset = 12;

    while (offset + 8 <= bytes.byteLength) {
        const chunkId = tag(offset);
        const chunkSize = view.getUint32(offset + 4, true);
        const chunkDataStart = offset + 8;

        if (chunkId === "fmt " && chunkSize >= 16 && chunkDataStart + 16 <= bytes.byteLength) {
            const channels = view.getUint16(chunkDataStart + 2, true);
            const sampleRate = view.getUint32(chunkDataStart + 4, true);
            const headerByteRate = view.getUint32(chunkDataStart + 8, true);
            const bitsPerSample = view.getUint16(chunkDataStart + 14, true);
            byteRate =
                headerByteRate > 0
                    ? headerByteRate
                    : Math.floor((sampleRate * channels * bitsPerSample) / 8);
        } else if (chunkId === "data") {
            const available = bytes.byteLength - chunkDataStart;
            // Streaming/unfinished WAVs sometimes store 0 or 0xFFFFFFFF as chunkSize.
            dataSize =
                chunkSize === 0 || chunkSize === 0xffffffff
                    ? available
                    : Math.min(chunkSize, available);
            break;
        }

        // RIFF chunks are word-aligned (padded to even byte boundary)
        const step = 8 + chunkSize + (chunkSize % 2);
        if (step <= 8) break;
        offset += step;
    }

    if (byteRate <= 0 || dataSize === null || dataSize <= 0) return null;
    return dataSize / byteRate;
}
