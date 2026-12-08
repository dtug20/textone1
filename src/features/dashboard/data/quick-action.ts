export interface QuickAction {
    id: "story" | "ad" | "movie" | "game" | "podcast" | "meditation";
    gradient: string;
};

export const quickActions: QuickAction[] = [
    { id: "story", gradient: "from-cyan-400 to-cyan-100" },
    { id: "ad", gradient: "from-pink-400 to-pink-100" },
    { id: "movie", gradient: "from-purple-400 to-purple-100" },
    { id: "game", gradient: "from-orange-400 to-orange-100" },
    { id: "podcast", gradient: "from-blue-400 to-blue-100" },
    { id: "meditation", gradient: "from-lime-400 to-lime-100" },
];
