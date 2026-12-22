
import { Request, Response } from "express";
import { z } from "zod";
import { pool } from "../config/database.js";
import { createOrder } from "../services/order.service.js";
import { calculateOrderETA } from "../services/eta.service.js";
import { AuthenticatedRequest } from "../middleware/auth.middleware.js";

const createOrderSchema = z.object({
    restaurantId: z.string().uuid(),
    deliveryAddress: z.string().min(5).max(500),
    deliveryLatitude: z.number().min(-90).max(90).optional(),
    deliveryLongitude: z.number().min(-180).max(180).optional(),
    items: z.array(
        z.object({
            menuItemId: z.string().uuid(),
            quantity: z.number().int().min(1).max(50)
        })
    ).min(1).max(50)
});

const isValidUUID = (value: string): boolean =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export async function createOrderController(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const validation = createOrderSchema.safeParse(req.body);

        if (!validation.success) {
            res.status(400).json({
                message: "Invalid order details",
                errors: validation.error.issues
            });
            return;
        }

        const idempotencyKey = req.headers["idempotency-key"];

        if (
            typeof idempotencyKey !== "string" ||
            idempotencyKey.length < 8 ||
            idempotencyKey.length > 100
        ) {
            res.status(400).json({
                message: "A valid Idempotency-Key header is required"
            });
            return;
        }

        const order = await createOrder({
            ...validation.data,
            customerId: authReq.user!.userId,
            idempotencyKey
        });

        res.status(201).json({
            message: "Order created successfully",
            order
        });

    } catch (error) {
        console.error("Create order error:", error);

        const message =
            error instanceof Error ? error.message : "Unable to create order";

        if (
            message === "Restaurant not found or inactive" ||
            message === "One or more menu items are invalid or unavailable" ||
            message === "Invalid menu item or quantity"
        ) {
            res.status(400).json({ message });
            return;
        }

        res.status(500).json({
            message: "Unable to create order"
        });
    }
}

export async function getOrderController(
    req: AuthenticatedRequest,
    res: Response
): Promise<void> {
    try {
        const user = req.user;
        const orderId = req.params.orderId;

        if (!user) {
            res.status(401).json({ message: "Authentication required" });
            return;
        }

        if (typeof orderId !== "string" || !isValidUUID(orderId)) {
            res.status(400).json({ message: "Invalid order ID" });
            return;
        }

        const result = await pool.query(
            `SELECT
                o.id,
                o.customer_id,
                o.restaurant_id,
                o.rider_id,
                o.status,
                o.delivery_address,
                o.delivery_latitude,
                o.delivery_longitude,
                o.total_amount,
                o.created_at,
                o.updated_at,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'itemName', oi.item_name,
                            'quantity', oi.quantity,
                            'unitPrice', oi.unit_price
                        )
                    ) FILTER (WHERE oi.id IS NOT NULL),
                    '[]'
                ) AS items
             FROM orders o
             LEFT JOIN order_items oi ON oi.order_id = o.id
             WHERE o.id = $1
               AND (
                   o.customer_id = $2
                   OR o.restaurant_id = $2
                   OR o.rider_id = $2
               )
             GROUP BY o.id`,
            [orderId, user.userId]
        );

        if (result.rows.length === 0) {
            res.status(404).json({ message: "Order not found" });
            return;
        }

        res.status(200).json({
            message: "Order retrieved successfully",
            order: result.rows[0]
        });

    } catch (error) {
        console.error("Get order error:", error);
        res.status(500).json({
            message: "Unable to retrieve order"
        });
    }
}

export async function trackOrderController(
    req: AuthenticatedRequest,
    res: Response
): Promise<void> {
    try {
        const orderId = req.params.orderId;

        if (typeof orderId !== "string" || !isValidUUID(orderId)) {
            res.status(400).json({ message: "Invalid order ID" });
            return;
        }

        const user = req.user;

        if (!user) {
            res.status(401).json({ message: "Authentication required" });
            return;
        }

        const access = await pool.query(
            `SELECT id
             FROM orders
             WHERE id = $1
               AND (
                   customer_id = $2
                   OR rider_id = $2
               )`,
            [orderId, user.userId]
        );

        if (access.rows.length === 0) {
            res.status(404).json({ message: "Order not found" });
            return;
        }

        const eta = await calculateOrderETA(orderId);

        res.status(200).json({
            message: eta
                ? "Order tracking information retrieved successfully"
                : "Order tracking information retrieved; ETA is not available yet",
            orderId,
            eta
        });

    } catch (error) {
        console.error("Track order error:", error);
        res.status(500).json({
            message: "Unable to retrieve order tracking information"
        });
    }
}
