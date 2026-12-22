import { dispatchQueue } from "../config/dispatch.queue.js";
import { pool } from "../config/database.js";

const MAX_DISPATCH_RETRIES = 5;

export async function dispatchOrder(
    orderId: string,
    automaticRetry = false
) {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        // Step 1: Lock the order.
        const orderResult = await client.query(
            `SELECT
                id,
                delivery_latitude,
                delivery_longitude,
                status,
                rider_id,
                dispatch_retry_count
             FROM orders
             WHERE id = $1
             FOR UPDATE`,
            [orderId]
        );

        if (orderResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return {
                success: false,
                message: "Order not found"
            };
        }

        const order = orderResult.rows[0];

        if (order.status !== "ready_for_pickup" || order.rider_id) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return {
                success: false,
                message: "Order is not eligible for dispatch"
            };
        }

        if (
            order.delivery_latitude === null ||
            order.delivery_longitude === null
        ) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return {
                success: false,
                message: "Order delivery coordinates are missing"
            };
        }

        // Step 2: Expire overdue offers.
        await client.query(
            `UPDATE dispatch_offers
             SET status = 'expired',
                 updated_at = NOW()
             WHERE status = 'pending'
               AND expires_at <= NOW()`
        );

        // Step 3: Enforce retry limit.
        if (automaticRetry) {
            const currentRetryCount = Number(
                order.dispatch_retry_count
            );

            if (currentRetryCount >= MAX_DISPATCH_RETRIES) {
                await client.query(
                    `UPDATE orders
                     SET dispatch_exhausted_at =
                         COALESCE(dispatch_exhausted_at, NOW()),
                         updated_at = NOW()
                     WHERE id = $1`,
                    [orderId]
                );

                await client.query("COMMIT");
                transactionStarted = false;

                return {
                    success: false,
                    message: "Maximum automatic dispatch retries reached"
                };
            }

            await client.query(
                `UPDATE orders
                 SET dispatch_retry_count = dispatch_retry_count + 1,
                     dispatch_last_attempt_at = NOW(),
                     updated_at = NOW()
                 WHERE id = $1`,
                [orderId]
            );
        }

        // Step 4: Check for an existing active offer.
        const existingOffer = await client.query(
            `SELECT id
             FROM dispatch_offers
             WHERE order_id = $1
               AND status = 'pending'
               AND expires_at > NOW()
             LIMIT 1`,
            [orderId]
        );

        if (existingOffer.rows.length > 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return {
                success: false,
                message: "Order already has an active rider offer"
            };
        }

        // Step 5: Find the nearest rider with available capacity.
        // Lock the rider profile to prevent concurrent over-assignment.
        const riderResult = await client.query(
            `SELECT
                rp.rider_id,
                rp.rider_capacity,
                ST_Distance(
                    rp.current_location,
                    ST_SetSRID(
                        ST_MakePoint($1, $2),
                        4326
                    )::geography
                ) AS distance_meters
             FROM rider_profiles rp
             JOIN users u ON u.id = rp.rider_id
             WHERE rp.is_online = TRUE
               AND rp.current_location IS NOT NULL
               AND rp.last_location_at > NOW() - INTERVAL '60 seconds'
               AND u.is_active = TRUE
               AND u.role = 'rider'

               AND (
                   SELECT COUNT(*)
                   FROM orders o
                   WHERE o.rider_id = rp.rider_id
                     AND o.status IN ('assigned', 'picked_up')
               ) + (
                   SELECT COUNT(*)
                   FROM dispatch_offers d
                   WHERE d.rider_id = rp.rider_id
                     AND d.status = 'pending'
                     AND d.expires_at > NOW()
               ) < rp.rider_capacity

             ORDER BY distance_meters ASC
             LIMIT 1
             FOR UPDATE OF rp SKIP LOCKED`,
            [order.delivery_longitude, order.delivery_latitude]
        );

        // Step 6: No eligible rider found.
        if (riderResult.rows.length === 0) {
            const updatedRetryCount = automaticRetry
                ? Number(order.dispatch_retry_count) + 1
                : Number(order.dispatch_retry_count);

            if (
                automaticRetry &&
                updatedRetryCount >= MAX_DISPATCH_RETRIES
            ) {
                await client.query(
                    `UPDATE orders
                     SET dispatch_exhausted_at =
                         COALESCE(dispatch_exhausted_at, NOW()),
                         updated_at = NOW()
                     WHERE id = $1`,
                    [orderId]
                );
            }

            await client.query("COMMIT");
            transactionStarted = false;

            return {
                success: false,
                message: "No available nearby riders found",
                retryCount: updatedRetryCount
            };
        }

        const riderId = riderResult.rows[0].rider_id;

        // Step 7: Create a 30-second offer.
        await client.query(
            `UPDATE rider_profiles rp
     SET is_available = (
         (
             SELECT COUNT(*)
             FROM orders o
             WHERE o.rider_id = rp.rider_id
               AND o.status IN ('assigned', 'picked_up')
         ) + (
             SELECT COUNT(*)
             FROM dispatch_offers d
             WHERE d.rider_id = rp.rider_id
               AND d.status = 'pending'
               AND d.expires_at > NOW()
         )
     ) < rp.rider_capacity,
     updated_at = NOW()
     WHERE rp.rider_id = $1`,
            [riderId]
        );

        const offerResult = await client.query(
            `INSERT INTO dispatch_offers (
                order_id,
                rider_id,
                expires_at
             )
             VALUES ($1, $2, NOW() + INTERVAL '30 seconds')
             RETURNING
                id,
                order_id,
                rider_id,
                status,
                offered_at,
                expires_at`,
            [orderId, riderId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        // Step 8: Schedule automatic retry after offer expiry.
        try {
            await dispatchQueue.add(
                "retry-order",
                {
                    orderId,
                    previousOfferId: offerResult.rows[0].id
                },
                {
                    delay: 30_000,
                    jobId: `dispatch-expiry-${offerResult.rows[0].id}`
                }
            );
        } catch (queueError) {
            console.error(
                "Failed to schedule dispatch expiry job:",
                queueError
            );
        }

        return {
            success: true,
            message: "Order offered to nearest rider",
            offer: offerResult.rows[0],
            distanceMeters: Math.round(
                Number(riderResult.rows[0].distance_meters)
            )
        };

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        throw error;

    } finally {
        client.release();
    }
}