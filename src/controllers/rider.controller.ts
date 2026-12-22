import { Request, Response } from "express";
import { z } from "zod";
import { pool } from "../config/database.js";
import { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { getSocketServer } from "../config/socket.js";
import { dispatchQueue } from "../config/dispatch.queue.js";
import { calculateOrderETA } from "../services/eta.service.js";

const locationSchema = z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
});

// Recalculate availability using active orders and pending offers.
async function refreshRiderAvailability(
    client: any,
    riderId: string
): Promise<void> {
    await client.query(
        `UPDATE rider_profiles rp
         SET is_available = (
             rp.is_online = TRUE
             AND (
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
             ) < rp.rider_capacity
         ),
         updated_at = NOW()
         WHERE rp.rider_id = $1`,
        [riderId]
    );
}

export async function updateRiderAvailability(
    req: Request,
    res: Response
): Promise<void> {
    const client = await pool.connect();

    try {
        const authReq = req as AuthenticatedRequest;

        const schema = z.object({
            isOnline: z.boolean(),
            latitude: z.number().min(-90).max(90).optional(),
            longitude: z.number().min(-180).max(180).optional()
        }).refine(
            data =>
                !data.isOnline ||
                (data.latitude !== undefined &&
                    data.longitude !== undefined),
            {
                message: "Latitude and longitude are required when going online"
            }
        );

        const validation = schema.safeParse(req.body);

        if (!validation.success) {
            res.status(400).json({
                message: "Invalid rider availability details",
                errors: validation.error.issues
            });
            return;
        }

        const { isOnline, latitude, longitude } = validation.data;
        const riderId = authReq.user!.userId;

        await client.query("BEGIN");

        if (isOnline) {
            await client.query(
                `UPDATE rider_profiles
                 SET is_online = TRUE,
                     current_location =
                         ST_SetSRID(
                             ST_MakePoint($1, $2),
                             4326
                         )::geography,
                     last_location_at = NOW(),
                     updated_at = NOW()
                 WHERE rider_id = $3`,
                [longitude, latitude, riderId]
            );
        } else {
            await client.query(
                `UPDATE rider_profiles
                 SET is_online = FALSE,
                     is_available = FALSE,
                     updated_at = NOW()
                 WHERE rider_id = $1`,
                [riderId]
            );
        }

        await refreshRiderAvailability(client, riderId);

        const result = await client.query(
            `SELECT
                rider_id,
                is_online,
                is_available,
                rider_capacity,
                last_location_at
             FROM rider_profiles
             WHERE rider_id = $1`,
            [riderId]
        );

        if (result.rows.length === 0) {
            await client.query("ROLLBACK");

            res.status(404).json({
                message: "Rider profile not found"
            });
            return;
        }

        await client.query("COMMIT");

        res.status(200).json({
            message: isOnline
                ? "Rider is now online"
                : "Rider is now offline",
            rider: result.rows[0]
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Rider availability error:", error);

        res.status(500).json({
            message: "Unable to update rider availability"
        });

    } finally {
        client.release();
    }
}

export async function updateRiderLocation(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const riderId = authReq.user!.userId;

        const validation = locationSchema.safeParse(req.body);

        if (!validation.success) {
            res.status(400).json({
                message: "Invalid GPS coordinates",
                errors: validation.error.issues
            });
            return;
        }

        const { latitude, longitude } = validation.data;

        const result = await pool.query(
            `UPDATE rider_profiles
             SET current_location =
                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
                 last_location_at = NOW(),
                 updated_at = NOW()
             WHERE rider_id = $3
               AND is_online = TRUE
             RETURNING
                 rider_id,
                 is_online,
                 is_available,
                 last_location_at`,
            [longitude, latitude, riderId]
        );

        if (result.rows.length === 0) {
            res.status(409).json({
                message: "Rider profile not found or rider is offline"
            });
            return;
        }

        const activeOrders = await pool.query(
            `SELECT id
             FROM orders
             WHERE rider_id = $1
               AND status IN ('assigned', 'picked_up')`,
            [riderId]
        );

        const io = getSocketServer();

        for (const order of activeOrders.rows) {
            const orderRoom = io.to(`order:${order.id}`);

            orderRoom.emit("rider:location", {
                orderId: order.id,
                riderId,
                latitude,
                longitude,
                timestamp: result.rows[0].last_location_at
            });

            const eta = await calculateOrderETA(order.id);

            if (eta) {
                orderRoom.emit("eta:update", eta);
            }
        }

        res.status(200).json({
            message: "Rider location updated successfully",
            rider: result.rows[0],
            activeOrders: activeOrders.rows.length
        });

    } catch (error) {
        console.error("Rider location error:", error);

        res.status(500).json({
            message: "Unable to update rider location"
        });
    }
}

export async function getRiderOffers(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;

        const result = await pool.query(
            `SELECT
                d.id AS offer_id,
                d.order_id,
                d.status AS offer_status,
                d.offered_at,
                d.expires_at,
                o.delivery_address,
                o.delivery_latitude,
                o.delivery_longitude,
                o.total_amount
             FROM dispatch_offers d
             JOIN orders o ON o.id = d.order_id
             WHERE d.rider_id = $1
               AND d.status = 'pending'
               AND d.expires_at > NOW()
             ORDER BY d.offered_at DESC`,
            [authReq.user!.userId]
        );

        res.status(200).json({
            message: "Rider offers retrieved successfully",
            offers: result.rows
        });

    } catch (error) {
        console.error("Get rider offers error:", error);

        res.status(500).json({
            message: "Failed to retrieve rider offers"
        });
    }
}

export async function respondToRiderOffer(
    req: Request,
    res: Response
): Promise<void> {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        const authReq = req as AuthenticatedRequest;
        const riderId = authReq.user!.userId;
        const offerId = req.params.offerId;

        if (
            typeof offerId !== "string" ||
            !z.string().uuid().safeParse(offerId).success
        ) {
            res.status(400).json({
                message: "Invalid offer ID"
            });
            return;
        }

        const schema = z.object({
            action: z.enum(["accept", "reject"])
        });

        const validation = schema.safeParse(req.body);

        if (!validation.success) {
            res.status(400).json({
                message: "Action must be accept or reject"
            });
            return;
        }

        const { action } = validation.data;

        await client.query("BEGIN");
        transactionStarted = true;

        const initialOffer = await client.query(
            `SELECT order_id
             FROM dispatch_offers
             WHERE id = $1
               AND rider_id = $2`,
            [offerId, riderId]
        );

        if (initialOffer.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(404).json({
                message: "Offer not found"
            });
            return;
        }

        const orderId = initialOffer.rows[0].order_id;

        const orderResult = await client.query(
            `SELECT id, status, rider_id
             FROM orders
             WHERE id = $1
             FOR UPDATE`,
            [orderId]
        );

        if (orderResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(404).json({
                message: "Order not found"
            });
            return;
        }

        const offerResult = await client.query(
            `SELECT id, status, expires_at
             FROM dispatch_offers
             WHERE id = $1
               AND rider_id = $2
             FOR UPDATE`,
            [offerId, riderId]
        );

        const offer = offerResult.rows[0];

        if (!offer || offer.status !== "pending") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(409).json({
                message: "This offer is no longer pending"
            });
            return;
        }

        // Handle expired offers.
        if (new Date(offer.expires_at).getTime() <= Date.now()) {
            await client.query(
                `UPDATE dispatch_offers
                 SET status = 'expired',
                     updated_at = NOW()
                 WHERE id = $1`,
                [offerId]
            );

            await refreshRiderAvailability(client, riderId);

            await client.query("COMMIT");
            transactionStarted = false;

            res.status(409).json({
                message: "Offer has expired"
            });
            return;
        }

        const order = orderResult.rows[0];

        if (order.status !== "ready_for_pickup" || order.rider_id) {
            await client.query(
                `UPDATE dispatch_offers
                 SET status = 'cancelled',
                     responded_at = NOW(),
                     updated_at = NOW()
                 WHERE id = $1`,
                [offerId]
            );

            await refreshRiderAvailability(client, riderId);

            await client.query("COMMIT");
            transactionStarted = false;

            res.status(409).json({
                message: "Order is no longer available for assignment"
            });
            return;
        }

        if (action === "accept") {
            // Lock the rider profile before confirming the assignment.
            const riderProfile = await client.query(
                `SELECT rider_id, rider_capacity
                 FROM rider_profiles
                 WHERE rider_id = $1
                 FOR UPDATE`,
                [riderId]
            );

            if (riderProfile.rows.length === 0) {
                await client.query("ROLLBACK");
                transactionStarted = false;

                res.status(404).json({
                    message: "Rider profile not found"
                });
                return;
            }
            const capacityCheck = await client.query(
                `SELECT
        rp.rider_capacity,
        (
            SELECT COUNT(*)
            FROM orders o
            WHERE o.rider_id = rp.rider_id
              AND o.status IN ('assigned', 'picked_up')
        ) AS active_orders,
        (
            SELECT COUNT(*)
            FROM dispatch_offers d
            WHERE d.rider_id = rp.rider_id
              AND d.status = 'pending'
              AND d.expires_at > NOW()
        ) AS pending_offers
     FROM rider_profiles rp
     WHERE rp.rider_id = $1`,
                [riderId]
            );

            const capacity = Number(capacityCheck.rows[0].rider_capacity);
            const activeOrders = Number(capacityCheck.rows[0].active_orders);
            const pendingOffers = Number(capacityCheck.rows[0].pending_offers);

            if (activeOrders + pendingOffers > capacity) {
                await client.query(
                    `UPDATE dispatch_offers
         SET status = 'cancelled',
             responded_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
                    [offerId]
                );

                await refreshRiderAvailability(client, riderId);

                await client.query("COMMIT");
                transactionStarted = false;

                res.status(409).json({
                    message: "Rider capacity has been reached"
                });
                return;
            }

            await client.query(
                `UPDATE dispatch_offers
                 SET status = 'accepted',
                     responded_at = NOW(),
                     updated_at = NOW()
                 WHERE id = $1`,
                [offerId]
            );

            await client.query(
                `UPDATE orders
                 SET rider_id = $1,
                     assigned_at = NOW(),
                     status = 'assigned',
                     updated_at = NOW()
                 WHERE id = $2`,
                [riderId, orderId]
            );

            await refreshRiderAvailability(client, riderId);

            await client.query("COMMIT");
            transactionStarted = false;

            res.status(200).json({
                message: "Order accepted successfully",
                orderId,
                riderId,
                status: "assigned"
            });
            return;
        }

        // Rider rejected the offer.
        await client.query(
            `UPDATE dispatch_offers
             SET status = 'rejected',
                 responded_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1`,
            [offerId]
        );

        await refreshRiderAvailability(client, riderId);

        await client.query("COMMIT");
        transactionStarted = false;

        await dispatchQueue.add(
            "retry-order",
            {
                orderId,
                previousOfferId: offerId
            },
            {
                jobId: `dispatch-rejection-${offerId}`
            }
        );

        res.status(200).json({
            message: "Order offer rejected successfully",
            offerId,
            status: "rejected",
            message_detail: "Another rider will be searched automatically."
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Respond to rider offer error:", error);

        res.status(500).json({
            message: "Failed to respond to rider offer"
        });

    } finally {
        client.release();
    }
}

export async function updateRiderOrderStatus(
    req: AuthenticatedRequest,
    res: Response
): Promise<void> {
    const orderId = req.params.orderId;

    if (
        typeof orderId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)
    ) {
        res.status(400).json({
            message: "Invalid order ID"
        });
        return;
    }

    const { status } = req.body;

    if (status !== "picked_up" && status !== "delivered") {
        res.status(400).json({
            message: "Status must be picked_up or delivered"
        });
        return;
    }

    const riderId = req.user?.userId;

    if (!riderId) {
        res.status(401).json({
            message: "Authentication required"
        });
        return;
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        const requiredPreviousStatus =
            status === "picked_up" ? "assigned" : "picked_up";

        const result = await client.query(
            `UPDATE orders
             SET status = $1,
                 updated_at = NOW()
             WHERE id = $2
               AND rider_id = $3
               AND status = $4
             RETURNING id, status, rider_id`,
            [status, orderId, riderId, requiredPreviousStatus]
        );

        if (result.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(409).json({
                message: "Order not found, not assigned to you, or invalid status transition"
            });
            return;
        }

        // Recalculate availability after every status transition.
        await refreshRiderAvailability(client, riderId);

        await client.query("COMMIT");
        transactionStarted = false;

        const io = getSocketServer();

        io.to(`order:${orderId}`).emit("order:status", {
            orderId,
            riderId,
            status,
            updatedAt: new Date().toISOString()
        });

        res.status(200).json({
            message: status === "picked_up"
                ? "Order picked up successfully"
                : "Order delivered successfully",
            order: result.rows[0]
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Rider order status error:", error);

        res.status(500).json({
            message: "Failed to update rider order status"
        });

    } finally {
        client.release();
    }
}