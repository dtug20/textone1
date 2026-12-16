import { createPolar, errors, type Environment } from "@polar-sh/sdk/2026-10";
import { env } from "@/lib/env";
import {
    CREDIT_EVENT_NAME,
    TOPUP_PACKS,
    computeOrgCreditSummary,
    tokensToDollars,
    type TopUpPackId,
} from "@/features/billing/data/credits";

export type PolarEnvironment = Environment;

export interface ConfiguredTopUpPack {
    id: TopUpPackId;
    dollars: number;
    tokens: number;
    productId: string;
    popular?: boolean;
}

export interface OrgCreditBalance {
    balance: number;
    balanceDollars: number;
    creditedUnits: number;
    consumedUnits: number;
    hasCustomer: boolean;
}

export class InsufficientCreditsError extends Error {
    readonly requiredTokens: number;
    readonly balance: number;

    constructor(requiredTokens: number, balance: number) {
        super(
            `Số dư không đủ (cần ${requiredTokens.toLocaleString("en-US")} token ≈ $${tokensToDollars(requiredTokens).toFixed(2)}, hiện có ${Math.max(0, Math.floor(balance)).toLocaleString("en-US")} token). Vui lòng nạp thêm tại /billing.`,
        );
        this.name = "InsufficientCreditsError";
        this.requiredTokens = requiredTokens;
        this.balance = balance;
    }
}

let cachedClient: ReturnType<typeof createPolar> | null = null;
let cachedKey = "";

interface PendingDeduction {
    referenceId: string;
    tokens: number;
    baselineConsumed: number;
    at: number;
}

const PENDING_TTL_MS = 20_000;
const pendingDeductions = new Map<string, PendingDeduction[]>();
const lastKnownConsumed = new Map<string, number>();

export function reconcilePendingBalance(
    orgId: string,
    rawCredited: number,
    rawConsumed: number,
    rawBalance: number,
    now = Date.now(),
) {
    lastKnownConsumed.set(orgId, rawConsumed);
    const entries = pendingDeductions.get(orgId);
    if (!entries?.length) {
        return {
            creditedUnits: rawCredited,
            consumedUnits: rawConsumed,
            balance: Math.max(0, rawBalance),
        };
    }

    // Drop expired entries or entries already reflected by Polar's meter aggregator.
    const active: PendingDeduction[] = [];
    let unreflected = 0;
    for (const item of entries) {
        if (now - item.at > PENDING_TTL_MS) continue;
        const deltaSeen = Math.max(0, rawConsumed - item.baselineConsumed);
        if (deltaSeen >= unreflected + item.tokens) continue;
        active.push(item);
        unreflected += item.tokens;
    }

    if (active.length > 0) pendingDeductions.set(orgId, active);
    else pendingDeductions.delete(orgId);

    const pendingDelta = Math.max(0, unreflected - Math.max(0, rawConsumed - (active[0]?.baselineConsumed ?? rawConsumed)));
    return {
        creditedUnits: rawCredited,
        consumedUnits: rawConsumed + pendingDelta,
        balance: Math.max(0, rawBalance - pendingDelta),
    };
}

export function trackPendingDeduction(orgId: string, referenceId: string, tokens: number, now = Date.now()) {
    const existing = (pendingDeductions.get(orgId) ?? []).filter((item) => now - item.at <= PENDING_TTL_MS);
    if (existing.some((item) => item.referenceId === referenceId)) return;
    const baselineConsumed = lastKnownConsumed.get(orgId) ?? 0;
    existing.push({ referenceId, tokens: Math.round(tokens), baselineConsumed, at: now });
    pendingDeductions.set(orgId, existing);
}

export function polarEnvironment(): PolarEnvironment {
    const raw = env.POLAR_ENVIRONMENT ?? env.POLAR_SERVER ?? "sandbox";
    return raw === "production" ? "production" : "sandbox";
}

export function polarBillingConfig() {
    const accessToken = env.POLAR_ACCESS_TOKEN;
    const meterId = env.POLAR_CREDIT_METER_ID;
    const packs: ConfiguredTopUpPack[] = TOPUP_PACKS.flatMap((pack) => {
        const productId = env[pack.envKey];
        if (!productId) return [];
        return [{
            id: pack.id,
            dollars: pack.dollars,
            tokens: pack.tokens,
            productId,
            popular: pack.popular,
        }];
    });
    return {
        enabled: Boolean(accessToken && meterId),
        environment: polarEnvironment(),
        meterId: meterId ?? null,
        packs,
    };
}

export function getPolarClient() {
    const accessToken = env.POLAR_ACCESS_TOKEN;
    if (!accessToken) {
        throw new Error("POLAR_ACCESS_TOKEN is required");
    }
    const environment = polarEnvironment();
    const key = `${environment}:${accessToken}`;
    if (!cachedClient || cachedKey !== key) {
        cachedClient = createPolar({ accessToken, environment });
        cachedKey = key;
    }
    return cachedClient;
}

const METER_HISTORY_START_ISO = "2024-01-01T00:00:00.000Z";

async function getMeterConsumedUnits(
    polar: ReturnType<typeof createPolar>,
    meterId: string,
    orgId: string,
): Promise<number> {
    try {
        const endTimestamp = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
        const quantities = await polar.meters.quantities(meterId, {
            external_customer_id: orgId,
            start_timestamp: METER_HISTORY_START_ISO,
            end_timestamp: endTimestamp,
            interval: "year",
        });
        return Math.max(0, Math.floor(quantities.total ?? 0));
    } catch {
        return 0;
    }
}

export async function getOrgCreditBalance(orgId: string): Promise<OrgCreditBalance> {
    const config = polarBillingConfig();
    if (!config.enabled || !config.meterId) {
        return {
            balance: 0,
            balanceDollars: 0,
            creditedUnits: 0,
            consumedUnits: 0,
            hasCustomer: false,
        };
    }
    const polar = getPolarClient();
    try {
        const state = await polar.customers.getStateExternal(orgId);
        const meter = state.active_meters.find((m) => m.meter_id === config.meterId);
        const polarCredited = Math.floor(meter?.credited_units ?? 0);
        const polarConsumed = meter
            ? Math.floor(meter.consumed_units ?? 0)
            : await getMeterConsumedUnits(polar, config.meterId, orgId);
        const summary = computeOrgCreditSummary(polarCredited, polarConsumed);
        const reconciled = reconcilePendingBalance(
            orgId,
            summary.creditedUnits,
            summary.consumedUnits,
            summary.balance,
        );
        return {
            balance: reconciled.balance,
            balanceDollars: tokensToDollars(reconciled.balance),
            creditedUnits: reconciled.creditedUnits,
            consumedUnits: reconciled.consumedUnits,
            hasCustomer: true,
        };
    } catch (error) {
        if (error instanceof errors.ResourceNotFound) {
            const polarConsumed = await getMeterConsumedUnits(polar, config.meterId, orgId);
            const summary = computeOrgCreditSummary(0, polarConsumed);
            const reconciled = reconcilePendingBalance(
                orgId,
                summary.creditedUnits,
                summary.consumedUnits,
                summary.balance,
            );
            return {
                balance: reconciled.balance,
                balanceDollars: tokensToDollars(reconciled.balance),
                creditedUnits: reconciled.creditedUnits,
                consumedUnits: reconciled.consumedUnits,
                hasCustomer: false,
            };
        }
        throw error;
    }
}

export async function assertSufficientCredits(
    orgId: string,
    requiredTokens: number,
): Promise<{ enforced: boolean; balance: number }> {
    const config = polarBillingConfig();
    if (!config.enabled || requiredTokens <= 0) {
        return { enforced: false, balance: Infinity };
    }
    const current = await getOrgCreditBalance(orgId);
    if (current.balance < requiredTokens) {
        throw new InsufficientCreditsError(requiredTokens, current.balance);
    }
    return { enforced: true, balance: current.balance };
}

export async function recordCreditUsage(params: {
    orgId: string;
    tokens: number;
    kind: "tts_generation" | "realtime_session";
    referenceId: string;
    characters?: number;
}): Promise<void> {
    const config = polarBillingConfig();
    if (!config.enabled || params.tokens <= 0) return;
    const polar = getPolarClient();
    const roundedTokens = Math.round(params.tokens);
    await polar.events.ingest({
        events: [
            {
                name: CREDIT_EVENT_NAME,
                external_customer_id: params.orgId,
                external_id: params.referenceId,
                metadata: {
                    tokens: roundedTokens,
                    kind: params.kind,
                    ...(params.characters !== undefined ? { characters: params.characters } : {}),
                },
            },
        ],
    });
    trackPendingDeduction(params.orgId, params.referenceId, roundedTokens);
}

export interface CheckoutConfirmation {
    id: string;
    status: "open" | "expired" | "confirmed" | "succeeded" | "failed";
    tokens: number;
    dollars: number;
}

export async function getCheckoutConfirmation(
    orgId: string,
    checkoutId: string,
): Promise<CheckoutConfirmation | null> {
    const config = polarBillingConfig();
    if (!config.enabled || !checkoutId) return null;
    const polar = getPolarClient();
    try {
        const checkout = await polar.checkouts.get(checkoutId);
        const metaOrgId = typeof checkout.metadata?.org_id === "string" ? checkout.metadata.org_id : null;
        const belongsToOrg =
            checkout.external_customer_id === orgId ||
            metaOrgId === orgId;
        if (!belongsToOrg) return null;

        const metaTokens = Number(checkout.metadata?.tokens);
        const matchedPack = config.packs.find(
            (p) => p.productId === checkout.product_id || p.id === checkout.metadata?.pack_id,
        );
        const tokens = Number.isFinite(metaTokens) && metaTokens > 0
            ? Math.round(metaTokens)
            : matchedPack
                ? matchedPack.tokens
                : Math.round(((checkout.amount ?? 0) / 100) * 100_000);

        return {
            id: checkout.id,
            status: checkout.status,
            tokens,
            dollars: tokensToDollars(tokens),
        };
    } catch {
        return null;
    }
}

export async function createTopUpCheckout(params: {
    orgId: string;
    packId: TopUpPackId;
    origin: string;
    customerEmail?: string;
    customerName?: string;
    returnPath?: string;
    ipAddress?: string;
}) {
    const config = polarBillingConfig();
    if (!config.enabled) {
        throw new Error("Polar billing is not configured on this server.");
    }
    const pack = config.packs.find((p) => p.id === params.packId);
    if (!pack) {
        throw new Error(`Top-up pack "${params.packId}" is not configured.`);
    }
    const origin = params.origin.replace(/\/$/, "");
    const returnPath = params.returnPath && params.returnPath.startsWith("/") ? params.returnPath : "/billing/return";
    const polar = getPolarClient();
    const checkout = await polar.checkouts.create({
        products: [pack.productId],
        external_customer_id: params.orgId,
        customer_email: params.customerEmail || undefined,
        customer_name: params.customerName || undefined,
        customer_ip_address: params.ipAddress || undefined,
        success_url: `${origin}/billing/return?checkout=success&checkout_id={CHECKOUT_ID}`,
        return_url: `${origin}${returnPath}`,
        metadata: {
            org_id: params.orgId,
            pack_id: pack.id,
            tokens: pack.tokens,
            dollars: pack.dollars,
        },
    });
    return { id: checkout.id, url: checkout.url, pack };
}

export async function createCustomerPortalSession(params: {
    orgId: string;
    origin: string;
}) {
    const config = polarBillingConfig();
    if (!config.enabled) {
        throw new Error("Polar billing is not configured on this server.");
    }
    const origin = params.origin.replace(/\/$/, "");
    const polar = getPolarClient();
    const session = await polar.customerSessions.create({
        external_customer_id: params.orgId,
        return_url: `${origin}/billing/return`,
    });
    return { url: session.customer_portal_url };
}

