import { headers } from "next/headers";
import { currentUser } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { env } from "@/lib/env";
import {
    createCustomerPortalSession,
    createTopUpCheckout,
    getCheckoutConfirmation,
    getOrgCreditBalance,
    polarBillingConfig,
} from "@/lib/polar";
import {
    TOKENS_PER_DOLLAR,
    TOKENS_PER_REALTIME_SESSION,
    TOKENS_PER_TTS_CHAR,
    topUpPackIdSchema,
} from "@/features/billing/data/credits";
import { createTRPCRouter, orgProcedure } from "../init";

async function resolveRequestOrigin(): Promise<string> {
    try {
        const hdrs = await headers();
        const forwardedHost = hdrs.get("x-forwarded-host")?.split(",")[0]?.trim();
        const host = forwardedHost || hdrs.get("host")?.trim();
        if (host) {
            const proto =
                hdrs.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
                (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
            return `${proto}://${host}`;
        }
    } catch {
        // Fallback to APP_URL outside an active HTTP request context.
    }
    return env.APP_URL;
}

export const billingRouter = createTRPCRouter({
    getStatus: orgProcedure
        .input(z.object({ checkoutId: z.string().min(1).max(200).optional() }).optional())
        .query(async ({ ctx, input }) => {
            const config = polarBillingConfig();
            const [creditState, checkoutConfirmation] = config.enabled
                ? await Promise.all([
                    getOrgCreditBalance(ctx.orgId),
                    input?.checkoutId
                        ? getCheckoutConfirmation(ctx.orgId, input.checkoutId)
                        : Promise.resolve(null),
                ])
                : [
                    {
                        balance: 0,
                        balanceDollars: 0,
                        creditedUnits: 0,
                        consumedUnits: 0,
                        hasCustomer: false,
                    },
                    null,
                ];

            return {
                enabled: config.enabled,
                environment: config.environment,
                ...creditState,
                checkoutConfirmation,
                packs: config.packs.map((pack) => ({
                    id: pack.id,
                    dollars: pack.dollars,
                    tokens: pack.tokens,
                    popular: Boolean(pack.popular),
                })),
                rates: {
                    tokensPerDollar: TOKENS_PER_DOLLAR,
                    tokensPerTtsChar: TOKENS_PER_TTS_CHAR,
                    tokensPerRealtimeSession: TOKENS_PER_REALTIME_SESSION,
                },
            };
        }),

    createTopUpCheckout: orgProcedure
        .input(z.object({ packId: topUpPackIdSchema }))
        .mutation(async ({ ctx, input }) => {
            if (!polarBillingConfig().enabled) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message: "Polar billing is not configured on this server.",
                });
            }
            try {
                const [user, origin] = await Promise.all([
                    currentUser(),
                    resolveRequestOrigin(),
                ]);
                const email = user?.primaryEmailAddress?.emailAddress ?? undefined;
                const name = user?.fullName ?? undefined;
                const checkout = await createTopUpCheckout({
                    orgId: ctx.orgId,
                    packId: input.packId,
                    origin,
                    customerEmail: email,
                    customerName: name,
                });
                return { url: checkout.url };
            } catch (error) {
                throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message: error instanceof Error ? error.message : "Could not start checkout.",
                });
            }
        }),

    createPortalSession: orgProcedure.mutation(async ({ ctx }) => {
        if (!polarBillingConfig().enabled) {
            throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "Polar billing is not configured on this server.",
            });
        }
        try {
            const origin = await resolveRequestOrigin();
            return await createCustomerPortalSession({
                orgId: ctx.orgId,
                origin,
            });
        } catch {
            throw new TRPCError({
                code: "NOT_FOUND",
                message: "Chưa có lịch sử giao dịch trên Polar. Hãy thực hiện ít nhất một lần nạp token trước.",
            });
        }
    }),
});

