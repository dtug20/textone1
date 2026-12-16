import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isPublicRoute = createRouteMatcher([
    "/sign-in(.*)",
    "/sign-up(.*)",
    "/billing/return(.*)",
    "/voice-packs(.*)",
    "/voice_packs.py",
    "/api/voice-packs(.*)",
    "/api/polar/webhook",
]);

const isOrgSelectionRoute = createRouteMatcher([
    "/org-selection(.*)"
]);

export default clerkMiddleware(async (auth, req) => {
    // Extension chunks authenticate with a short-lived, signed session capability.
    if (/^\/api\/realtime\/(?:chunk|ready|pipeline)$/.test(req.nextUrl.pathname)) return NextResponse.next();
    const { userId, orgId } = await auth();

    // Allow public routes
    if (isPublicRoute(req)) {
        return NextResponse.next();
    }

    // Protect non-public routes
    if (!userId) {
        await auth.protect();
    }

    // Allow org selection page
    if (isOrgSelectionRoute(req)) {
        return NextResponse.next();
    }

    // For all protected routes, ensure org is selected
    if (userId && !orgId) {
        const orgSelection = new URL("/org-selection", req.url);

        return NextResponse.redirect(orgSelection);
    }

    return NextResponse.next();
});

export const config = {
    matcher: [
        // Skip Next.js and Vercel internals and all static files, unless found in search params
        '/((?!_next|_vercel|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        // Always run for API routes
        '/(api|trpc)(.*)',
    ],
};
