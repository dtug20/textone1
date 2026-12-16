import { auth, currentUser } from "@clerk/nextjs/server";
import { createTopUpCheckout, polarBillingConfig } from "@/lib/polar";
import { topUpPackIdSchema } from "@/features/billing/data/credits";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
    const { userId, orgId } = await auth();
    if (!userId || !orgId) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const config = polarBillingConfig();
    if (!config.enabled) {
        return Response.json({ error: "Polar billing is not configured." }, { status: 503 });
    }

    const url = new URL(request.url);
    const packParam = url.searchParams.get("pack");
    const productParam = url.searchParams.get("products");

    let packId = topUpPackIdSchema.safeParse(packParam).data;
    if (!packId && productParam) {
        packId = config.packs.find((p) => p.productId === productParam)?.id;
    }
    if (!packId) {
        return Response.json({ error: "Invalid or missing top-up pack." }, { status: 400 });
    }

    const ipAddress =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        request.headers.get("x-real-ip") ??
        request.headers.get("cf-connecting-ip") ??
        undefined;

    try {
        const user = await currentUser();
        const email = user?.primaryEmailAddress?.emailAddress ?? undefined;
        const name = user?.fullName ?? undefined;
        const checkout = await createTopUpCheckout({
            orgId,
            packId,
            origin: url.origin,
            customerEmail: email,
            customerName: name,
            ipAddress,
        });

        const redirectUrl = new URL(checkout.url);
        const theme = url.searchParams.get("theme");
        if (theme === "light" || theme === "dark") {
            redirectUrl.searchParams.set("theme", theme);
        }
        return Response.redirect(redirectUrl.toString(), 302);
    } catch (error) {
        console.error("[polar-checkout]", error);
        return Response.json({ error: "Could not create checkout session." }, { status: 500 });
    }
}

