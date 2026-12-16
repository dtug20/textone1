import { webhooks } from "@polar-sh/sdk/2026-10";

export const runtime = "nodejs";

// Bounded in-memory deduplication by `webhook-id` header for retry safety.
const processedDeliveries = new Set<string>();
const MAX_DELIVERY_CACHE = 1000;

function rememberDelivery(id: string): boolean {
    if (!id) return false;
    if (processedDeliveries.has(id)) return true;
    processedDeliveries.add(id);
    if (processedDeliveries.size > MAX_DELIVERY_CACHE) {
        const oldest = processedDeliveries.values().next().value;
        if (oldest) processedDeliveries.delete(oldest);
    }
    return false;
}

export async function POST(request: Request): Promise<Response> {
    const secret = process.env.POLAR_WEBHOOK_SECRET;
    if (!secret) {
        return Response.json({ received: false, error: "POLAR_WEBHOOK_SECRET is not configured" }, { status: 503 });
    }

    const body = await request.text();
    const webhookId = request.headers.get("webhook-id") ?? "";
    const headers = {
        "webhook-id": webhookId,
        "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
        "webhook-signature": request.headers.get("webhook-signature") ?? "",
    };

    let event: webhooks.WebhookPayload;
    try {
        event = await webhooks.validateEvent(body, headers, secret);
    } catch (error) {
        if (error instanceof webhooks.PolarWebhookVerificationError) {
            return Response.json({ received: false }, { status: 403 });
        }
        if (error instanceof webhooks.PolarWebhookUnknownTypeError) {
            return Response.json({ received: true }, { status: 202 });
        }
        if (error instanceof webhooks.PolarWebhookError) {
            return Response.json({ received: false }, { status: 400 });
        }
        throw error;
    }

    if (rememberDelivery(webhookId)) {
        return Response.json({ received: true, duplicate: true }, { status: 202 });
    }

    // Polar Meter Credit benefits automatically credit the customer's meter on
    // paid orders; log verified lifecycle events for observability.
    switch (event.type) {
        case "order.paid":
            console.info("[polar-webhook] order.paid", {
                orderId: event.data.id,
                customerId: event.data.customer_id,
                amount: event.data.total_amount,
                currency: event.data.currency,
            });
            break;
        case "benefit_grant.created":
        case "benefit_grant.updated":
        case "benefit_grant.revoked":
            console.info(`[polar-webhook] ${event.type}`, {
                grantId: event.data.id,
                benefitId: event.data.benefit_id,
                customerId: event.data.customer_id,
            });
            break;
        case "customer.state_changed":
            console.info("[polar-webhook] customer.state_changed", {
                customerId: event.data.id,
                externalId: event.data.external_id,
            });
            break;
    }

    return Response.json({ received: true }, { status: 202 });
}

