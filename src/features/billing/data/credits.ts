import { z } from "zod";
import { COST_PER_UNIT } from "@/features/text-to-speech/data/constants";

/**
 * Prepaid credit unit system:
 * - $1.00 = 100,000 tokens
 * - New accounts start with $15.00 (1,500,000 tokens) free starter credit
 * - Web TTS = 300 tokens / character ($0.003 / char, matching COST_PER_UNIT)
 * - Extension Realtime session = 100,000 tokens / session ($1.00 / session)
 */
export const TOKENS_PER_DOLLAR = 100_000;
export const FREE_STARTER_CREDITS_DOLLARS = 15;
export const FREE_STARTER_CREDITS_TOKENS = FREE_STARTER_CREDITS_DOLLARS * TOKENS_PER_DOLLAR; // 1,500,000 ($15.00)
export const TOKENS_PER_TTS_CHAR = Math.round(COST_PER_UNIT * TOKENS_PER_DOLLAR); // 300
export const TOKENS_PER_REALTIME_SESSION = TOKENS_PER_DOLLAR; // 100,000 ($1.00)
export const CREDIT_EVENT_NAME = "credit_usage";

export const topUpPackIdSchema = z.enum(["pack_1", "pack_5", "pack_10", "pack_25"]);
export type TopUpPackId = z.infer<typeof topUpPackIdSchema>;

export interface TopUpPackDefinition {
    id: TopUpPackId;
    dollars: number;
    tokens: number;
    envKey:
    | "POLAR_TOPUP_1_PRODUCT_ID"
    | "POLAR_TOPUP_5_PRODUCT_ID"
    | "POLAR_TOPUP_10_PRODUCT_ID"
    | "POLAR_TOPUP_25_PRODUCT_ID";
    popular?: boolean;
}

export const TOPUP_PACKS: readonly TopUpPackDefinition[] = [
    {
        id: "pack_1",
        dollars: 1,
        tokens: 100_000,
        envKey: "POLAR_TOPUP_1_PRODUCT_ID",
    },
    {
        id: "pack_5",
        dollars: 5,
        tokens: 500_000,
        envKey: "POLAR_TOPUP_5_PRODUCT_ID",
        popular: true,
    },
    {
        id: "pack_10",
        dollars: 10,
        tokens: 1_000_000,
        envKey: "POLAR_TOPUP_10_PRODUCT_ID",
    },
    {
        id: "pack_25",
        dollars: 25,
        tokens: 2_500_000,
        envKey: "POLAR_TOPUP_25_PRODUCT_ID",
    },
] as const;

export function ttsTokensForText(text: string): number {
    const chars = text.trim().length;
    return Math.max(0, chars * TOKENS_PER_TTS_CHAR);
}

export function tokensToDollars(tokens: number): number {
    return tokens / TOKENS_PER_DOLLAR;
}

export function formatUsd(dollars: number): string {
    if (Math.abs(dollars) > 0 && Math.abs(dollars) < 0.01) {
        return `$${dollars.toFixed(4)}`;
    }
    return `$${dollars.toFixed(2)}`;
}

/**
 * Format a USD balance without hiding sub-cent TTS deductions (e.g. $9.997 stays "$9.997"
 * instead of rounding back up to "$10.00", while exact cents like 10 stay "$10.00").
 */
export function formatBalanceUsd(dollars: number): string {
    const safe = Math.max(0, Number.isFinite(dollars) ? dollars : 0);
    const fixed4 = safe.toFixed(4);
    const trimmed = fixed4.replace(/0+$/, "");
    const [, dec = ""] = trimmed.split(".");
    if (dec.length <= 2) {
        return `$${safe.toFixed(2)}`;
    }
    return `$${trimmed}`;
}

export function computeOrgCreditSummary(
    polarCreditedUnits: number,
    polarConsumedUnits: number,
): { creditedUnits: number; consumedUnits: number; balance: number } {
    const safePolarCredited = Math.max(0, Math.floor(polarCreditedUnits));
    const consumedUnits = Math.max(0, Math.floor(polarConsumedUnits));
    const creditedUnits = FREE_STARTER_CREDITS_TOKENS + safePolarCredited;
    const balance = Math.max(0, creditedUnits - consumedUnits);
    return { creditedUnits, consumedUnits, balance };
}

export function usagePercentage(creditedUnits: number, consumedUnits: number): number {
    if (creditedUnits <= 0) return 0;
    return Math.min(100, Math.max(0, (consumedUnits / creditedUnits) * 100));
}

