interface Slider {
    id: "temperature" | "topP" | "topK" | "repetitionPenalty";
    min: number;
    max: number;
    step: number;
    defaultValue: number;
};

export const sliders: Slider[] = [
    {
        id: "temperature",
        min: 0,
        max: 2,
        step: 0.1,
        defaultValue: 0.8,
    },
    {
        id: "topP",
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 0.95,
    },
    {
        id: "topK",
        min: 1,
        max: 10000,
        step: 100,
        defaultValue: 1000,
    },
    {
        id: "repetitionPenalty",
        min: 1,
        max: 2,
        step: 0.1,
        defaultValue: 1.2,
    },
];
