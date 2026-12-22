
import { Worker } from "bullmq";
import { redis } from "../config/redis.js";
import { pool } from "../config/database.js";
import { dispatchOrder } from "../services/dispatch.service.js";
import { dispatchQueue } from "../config/dispatch.queue.js";

interface DispatchJobData {
    orderId: string;
    previousOfferId: string;
}

const MAX_RETRIES = 5;
const RETRY_DELAY = 15_000;

export const dispatchWorker = new Worker<DispatchJobData>(
    "order-dispatch",
    async (job) => {
        const { orderId, previousOfferId } = job.data;

        console.log(`Processing dispatch retry for order: ${orderId}`);

        // Step 1: Check the previous offer and latest offer.
        const offerResult = await pool.query(
            `SELECT
                d.status,
                d.expires_at,
                (
                    SELECT latest.id
                    FROM dispatch_offers latest
                    WHERE latest.order_id = d.order_id
                    ORDER BY latest.created_at DESC, latest.id DESC
                    LIMIT 1
                ) AS latest_offer_id
             FROM dispatch_offers d
             WHERE d.id = $1
               AND d.order_id = $2`,
            [previousOfferId, orderId]
        );

        if (offerResult.rows.length === 0) {
            console.log("Previous offer not found. Skipping retry.");
            return;
        }

        const previousOffer = offerResult.rows[0];

        // Step 2: Ignore stale jobs.
        if (previousOffer.latest_offer_id !== previousOfferId) {
            console.log("A newer offer already exists. Skipping stale retry.");
            return;
        }

        // Step 3: Validate previous offer status.
        if (
            previousOffer.status !== "rejected" &&
            previousOffer.status !== "expired" &&
            previousOffer.status !== "pending"
        ) {
            console.log(
                `Previous offer is ${previousOffer.status}. Skipping retry.`
            );
            return;
        }

        // Step 4: Wait until a pending offer expires.
        if (
            previousOffer.status === "pending" &&
            new Date(previousOffer.expires_at).getTime() > Date.now()
        ) {
            console.log("Previous offer has not expired yet.");
            return;
        }

        // Step 5: Read the persistent order-level retry counter.
        const orderResult = await pool.query(
            `SELECT dispatch_retry_count, status, rider_id
             FROM orders
             WHERE id = $1`,
            [orderId]
        );

        if (orderResult.rows.length === 0) {
            console.log("Order not found. Skipping retry.");
            return;
        }

        const order = orderResult.rows[0];
        const retryCount = Number(order.dispatch_retry_count);

        if (order.status !== "ready_for_pickup" || order.rider_id) {
            console.log("Order is no longer eligible for dispatch.");
            return;
        }

        if (retryCount >= MAX_RETRIES) {
            await pool.query(
                `UPDATE orders
         SET dispatch_exhausted_at =
             COALESCE(dispatch_exhausted_at, NOW()),
             updated_at = NOW()
         WHERE id = $1
           AND status = 'ready_for_pickup'
           AND rider_id IS NULL`,
                [orderId]
            );

            console.warn(
                `Maximum automatic retries reached for order ${orderId}. Manual dispatch required.`
            );
            return;
        }

        // Step 6: Dispatch using the database-managed retry counter.
        const result = await dispatchOrder(orderId, true);

        console.log("Dispatch retry result:", result);

        // Step 7: Schedule another retry if no rider is available.
        if (
            !result.success &&
            result.message === "No available nearby riders found"
        ) {
            const updatedRetryCount = Number(result.retryCount);

            if (updatedRetryCount >= MAX_RETRIES) {
                console.warn(
                    `Maximum automatic retries reached for order ${orderId}. Manual dispatch required.`
                );
                return;
            }

            await dispatchQueue.add(
                "retry-order",
                {
                    orderId,
                    previousOfferId
                },
                {
                    delay: RETRY_DELAY,
                    jobId: `dispatch-retry-${previousOfferId}-${updatedRetryCount}-${Date.now()}`
                }
            );

            console.log(
                `No riders available. Retry ${updatedRetryCount}/${MAX_RETRIES} scheduled in 15 seconds.`
            );
        }
    },
    {
        connection: redis,
        concurrency: 5
    }
);

dispatchWorker.on("completed", (job) => {
    console.log(`Dispatch job ${job.id} completed.`);
});

dispatchWorker.on("failed", (job, error) => {
    console.error(`Dispatch job ${job?.id} failed:`, error);
});

dispatchWorker.on("error", (error) => {
    console.error("Dispatch worker error:", error);
});

console.log("Order dispatch worker initialized");
