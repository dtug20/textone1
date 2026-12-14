'use client';

import { createContext, useContext } from "react";
import type { inferRouterOutputs } from "@trpc/server";

import type { AppRouter } from "@/trpc/routers/_app";

type TTSVoiceItem =
    inferRouterOutputs<AppRouter>["voices"]["getAll"]["custom"][number];


interface TTSVoicesContextValue {
    customVoices: TTSVoiceItem[];
    savedVoices: TTSVoiceItem[];
    systemVoices: TTSVoiceItem[];
    allVoices: TTSVoiceItem[];
};

const TTSVoicesContext = createContext<TTSVoicesContextValue | null>(null);

export function TTSVoicesProvider({
    children,
    value,
}: {
    children: React.ReactNode;
    value: TTSVoicesContextValue;
}) {
    return (
        <TTSVoicesContext.Provider value={value}>
            {children}
        </TTSVoicesContext.Provider>
    );
};

export function groupTTSVoices(voices: {
    custom: TTSVoiceItem[];
    saved: TTSVoiceItem[];
    system: TTSVoiceItem[];
}): TTSVoicesContextValue {
    const savedVoices = voices.saved.filter((voice) => voice.variant === "CUSTOM");
    return {
        customVoices: voices.custom,
        savedVoices,
        systemVoices: voices.system,
        allVoices: [...voices.custom, ...savedVoices, ...voices.system],
    };
};

export function useTTSVoices() {
    const context = useContext(TTSVoicesContext);

    if (!context) {
        throw new Error("useTTSVoices must be used within TTSVoicesProvider");
    }

    return context;
};


