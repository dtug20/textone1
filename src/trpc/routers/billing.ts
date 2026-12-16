import { currentUser } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { env } from "@/lib/env";
import {
    createCustomerPortalSession,
    createTopUpCheckout,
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

export const billingRouter = createTRPCRouter({
    getStatus: orgProcedure.query(async ({ ctx }) => {
        const config = polarBillingConfig();
        const creditState = config.enabled
            ? await getOrgCreditBalance(ctx.orgId)
            : {
                balance: 0,
                balanceDollars: 0,
                creditedUnits: 0,
                consumedUnits: 0,
                hasCustomer: false,
            };

        return {
            enabled: config.enabled,
            environment: config.environment,
            ...creditState,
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
                const user = await currentUser();
                const email = user?.primaryEmailAddress?.emailAddress ?? undefined;
                const name = user?.fullName ?? undefined;
                const checkout = await createTopUpCheckout({
                    orgId: ctx.orgId,
                    packId: input.packId,
                    origin: env.APP_URL,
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
            return await createCustomerPortalSession({
                orgId: ctx.orgId,
                origin: env.APP_URL,
            });
        } catch {
            throw new TRPCError({
                code: "NOT_FOUND",
                message: "Chưa có lịch sử giao dịch trên Polar. Hãy thực hiện ít nhất một lần nạp token trước.",
            });
        }
    }),
});

