
import crypto from "crypto";
import { pool } from "../config/database.js";

interface PaymentWebhookInput {
    eventId: string;
    eventType: string;
    orderId: string;
    amount: number;
}

const WEBHOOK_TOLERANCE_SECONDS = 300;

export function verifyPaymentSignature(
    rawBody: Buffer,
    signatureHeader: string
): boolean {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;

    if (!secret || !signatureHeader) {
        return false;
    }

    const match = signatureHeader.match(
        /^t=(\d+),v1=([a-fA-F0-9]{64})$/
    );

    if (!match) {
        return false;
    }

    const timestamp = Number(match[1]);
    const receivedSignature = match[2];

    if (!Number.isSafeInteger(timestamp)) {
        return false;
    }

    const currentTimestamp = Math.floor(Date.now() / 1000);

    if (
        Math.abs(currentTimestamp - timestamp) >
        WEBHOOK_TOLERANCE_SECONDS
    ) {
        return false;
    }

    const signedPayload = Buffer.concat([
        Buffer.from(`${timestamp}.`, "utf8"),
        rawBody
    ]);

    const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(signedPayload)
        .digest("hex");

    const received = Buffer.from(receivedSignature, "hex");
    const expected = Buffer.from(expectedSignature, "hex");

    return (
        received.length === expected.length &&
        crypto.timingSafeEqual(received, expected)
    );
}

export async function processPaymentWebhook(
    input: PaymentWebhookInput
) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const eventResult = await client.query(
            `INSERT INTO payment_webhook_events
                (provider, event_id, event_type)
             VALUES ('mock', $1, $2)
             ON CONFLICT (provider, event_id) DO NOTHING
             RETURNING id`,
            [input.eventId, input.eventType]
        );

        if (eventResult.rows.length === 0) {
            await client.query("COMMIT");

            return {
                success: true,
                duplicate: true
            };
        }

        const paymentResult = await client.query(
            `SELECT id, status, amount
             FROM payments
             WHERE order_id = $1
             FOR UPDATE`,
            [input.orderId]
        );

        if (paymentResult.rows.length === 0) {
            throw new Error("Payment record not found");
        }

        const payment = paymentResult.rows[0];

        if (Number(payment.amount) !== input.amount) {
            throw new Error("Payment amount mismatch");
        }

        if (
            payment.status !== "pending" &&
            payment.status !== "authorized"
        ) {
            throw new Error("Payment is already finalized");
        }

        await client.query(
            `UPDATE payments
             SET status = 'captured',
                 updated_at = NOW()
             WHERE id = $1`,
            [payment.id]
        );

        await client.query("COMMIT");

        return {
            success: true,
            duplicate: false
        };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}
