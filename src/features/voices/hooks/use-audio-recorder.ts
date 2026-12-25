import { useState, useRef, useCallback, useEffect } from "react";
import WaveSurfer from "wavesurfer.js";
import RecordPlugin from "wavesurfer.js/dist/plugins/record.esm.js";
import { encodeMonoPcm16Wav, RECORDED_WAV_SAMPLE_RATE } from "@/lib/audio-wav";

const PREFERRED_MIME_TYPES = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
];

function pickRecorderMimeType(): string {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
        return "";
    }
    return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function mixToMono(audioBuffer: AudioBuffer): Float32Array {
    const { numberOfChannels, length } = audioBuffer;
    if (numberOfChannels === 1) {
        return audioBuffer.getChannelData(0);
    }
    const mixed = new Float32Array(length);
    for (let ch = 0; ch < numberOfChannels; ch++) {
        const channelData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
            mixed[i] += channelData[i] / numberOfChannels;
        }
    }
    return mixed;
}

async function transcodeToMonoWav(rawBlob: Blob): Promise<{ blob: Blob; duration: number | null }> {
    const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
        return { blob: rawBlob, duration: null };
    }

    const decodeCtx = new AudioCtx();
    try {
        const arrayBuffer = await rawBlob.arrayBuffer();
        const decoded = await decodeCtx.decodeAudioData(arrayBuffer);

        if (decoded.length === 0 || decoded.duration <= 0) {
            return { blob: rawBlob, duration: 0 };
        }

        const targetRate = RECORDED_WAV_SAMPLE_RATE;
        let monoSamples: Float32Array;
        let sampleRate = decoded.sampleRate;

        if (typeof OfflineAudioContext !== "undefined" && decoded.sampleRate !== targetRate) {
            try {
                const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
                const offline = new OfflineAudioContext(1, frameCount, targetRate);
                const source = offline.createBufferSource();
                source.buffer = decoded;
                source.connect(offline.destination);
                source.start(0);
                const rendered = await offline.startRendering();
                monoSamples = rendered.getChannelData(0);
                sampleRate = rendered.sampleRate;
            } catch {
                monoSamples = mixToMono(decoded);
            }
        } else {
            monoSamples = mixToMono(decoded);
        }

        const wavBuffer = encodeMonoPcm16Wav(monoSamples, sampleRate);
        return {
            blob: new Blob([wavBuffer], { type: "audio/wav" }),
            duration: monoSamples.length / sampleRate,
        };
    } catch {
        return { blob: rawBlob, duration: null };
    } finally {
        await decodeCtx.close().catch(() => { });
    }
}

export function useAudioRecorder() {
    const [isRecording, setIsRecording] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [elapsedTime, setElapsedTime] = useState(0);
    const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const [error, setError] = useState<"micDenied" | "micFailed" | null>(null);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const streamRef = useRef<MediaStream | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const wsRef = useRef<WaveSurfer | null>(null);
    const micStreamRef = useRef<{ onDestroy: () => void } | null>(null);

    const destroyWaveSurfer = useCallback(() => {
        if (micStreamRef.current) {
            micStreamRef.current.onDestroy();
            micStreamRef.current = null;
        }

        if (wsRef.current) {
            wsRef.current.destroy();
            wsRef.current = null;
        }
    }, []);

    const cleanup = useCallback(() => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }

        const mr = mediaRecorderRef.current;
        if (mr) {
            mr.ondataavailable = null;
            mr.onstop = null;
            mr.onerror = null;
            if (mr.state !== "inactive") {
                try {
                    mr.stop();
                } catch {
                    // Ignore stop errors during teardown
                }
            }
            mediaRecorderRef.current = null;
        }

        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }

        destroyWaveSurfer();
    }, [destroyWaveSurfer]);

    useEffect(() => {
        return () => {
            cleanup();
        };
    }, [cleanup]);

    useEffect(() => {
        if (!isRecording || !containerRef.current || !streamRef.current) return;

        const ws = WaveSurfer.create({
            container: containerRef.current,
            waveColor: "hsl(var(--foreground) / 0.5)",
            height: 144,
            barWidth: 1,
            barGap: 2,
            barRadius: 1,
            cursorWidth: 0,
            barMinHeight: 10,
            barHeight: 2,
            normalize: true,
        });

        wsRef.current = ws;

        const record = ws.registerPlugin(
            RecordPlugin.create({
                scrollingWaveform: true,
            }),
        );

        const handle = record.renderMicStream(streamRef.current);
        micStreamRef.current = handle;

        return () => {
            destroyWaveSurfer();
        };
    }, [isRecording, destroyWaveSurfer]);

    const startRecording = useCallback(async () => {
        try {
            setError(null);
            setAudioBlob(null);
            setElapsedTime(0);
            chunksRef.current = [];

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
            });

            streamRef.current = stream;

            const mimeType = pickRecorderMimeType();
            const mediaRecorder = new MediaRecorder(
                stream,
                mimeType ? { mimeType } : undefined,
            );

            mediaRecorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    chunksRef.current.push(event.data);
                }
            };

            mediaRecorderRef.current = mediaRecorder;
            mediaRecorder.start(250);
            setIsRecording(true);

            const startTime = Date.now();
            timerRef.current = setInterval(() => {
                setElapsedTime((Date.now() - startTime) / 1000);
            }, 100);
        } catch (err) {
            cleanup();
            if (err instanceof DOMException && err.name === "NotAllowedError") {
                setError("micDenied");
            } else {
                setError("micFailed");
            }
        }
    }, [cleanup]);

    const stopRecording = useCallback(
        (onBlob?: (blob: Blob) => void) => {
            const mediaRecorder = mediaRecorderRef.current;
            if (!mediaRecorder || mediaRecorder.state === "inactive") return;

            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }

            setIsProcessing(true);

            mediaRecorder.onstop = async () => {
                const rawMime = mediaRecorder.mimeType || "audio/webm";
                const rawBlob = new Blob(chunksRef.current, { type: rawMime });
                chunksRef.current = [];

                setIsRecording(false);
                cleanup();

                const { blob, duration } = await transcodeToMonoWav(rawBlob);
                if (duration !== null) {
                    setElapsedTime(duration);
                }
                setAudioBlob(blob);
                setIsProcessing(false);
                onBlob?.(blob);
            };

            try {
                mediaRecorder.requestData();
            } catch {
                // Some browsers disallow requestData right before stop
            }
            mediaRecorder.stop();
        },
        [cleanup],
    );

    const resetRecording = useCallback(() => {
        cleanup();
        chunksRef.current = [];
        setIsRecording(false);
        setIsProcessing(false);
        setElapsedTime(0);
        setAudioBlob(null);
        setError(null);
    }, [cleanup]);

    return {
        isRecording,
        isProcessing,
        elapsedTime,
        audioBlob,
        containerRef,
        error,
        startRecording,
        stopRecording,
        resetRecording,
    };
}
