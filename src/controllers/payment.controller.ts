
import { Request, Response } from "express";
import {
    processPaymentWebhook,
    verifyPaymentSignature
} from "../services/payment.service.js";

export async function handlePaymentWebhook(
    req: Request,
    res: Response
): Promise<Response> {
    try {
        if (!Buffer.isBuffer(req.body)) {
            return res.status(400).json({
                message: "Raw request body is required"
            });
        }

        const signature = req.headers["x-signature"];

        if (typeof signature !== "string") {
            return res.status(400).json({
                message: "Missing X-Signature header"
            });
        }

        const isValid = verifyPaymentSignature(
            req.body,
            signature
        );

        if (!isValid) {
            return res.status(401).json({
                message: "Invalid or expired payment signature"
            });
        }

        let payload: any;

        try {
            payload = JSON.parse(req.body.toString("utf8"));
        } catch {
            return res.status(400).json({
                message: "Invalid JSON payload"
            });
        }

        if (
            typeof payload.id !== "string" ||
            !payload.id.trim() ||
            payload.type !== "payment.succeeded" ||
            typeof payload.data?.order_id !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                payload.data.order_id
            ) ||
            typeof payload.data.amount !== "number" ||
            !Number.isFinite(payload.data.amount) ||
            payload.data.amount <= 0
        ) {
            return res.status(400).json({
                message: "Invalid payment event payload"
            });
        }

        const result = await processPaymentWebhook({
            eventId: payload.id,
            eventType: payload.type,
            orderId: payload.data.order_id,
            amount: payload.data.amount
        });

        return res.status(200).json({
            message: result.duplicate
                ? "Duplicate event ignored"
                : "Payment event processed successfully",
            ...result
        });
    } catch (error) {
        console.error("Payment webhook error:", error);

        return res.status(500).json({
            message: "Payment webhook processing failed"
        });
    }
}
