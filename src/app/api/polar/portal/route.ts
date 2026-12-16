import { auth } from "@clerk/nextjs/server";
import { createCustomerPortalSession, polarBillingConfig } from "@/lib/polar";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
    const { userId, orgId } = await auth();
    if (!userId || !orgId) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!polarBillingConfig().enabled) {
        return Response.json({ error: "Polar billing is not configured." }, { status: 503 });
    }

    const url = new URL(request.url);
    try {
        const session = await createCustomerPortalSession({
            orgId,
            origin: url.origin,
        });
        return Response.redirect(session.url, 302);
    } catch (error) {
        console.error("[polar-portal]", error);
        return Response.redirect(new URL("/billing?portal=unavailable", url.origin), 302);
    }
}

