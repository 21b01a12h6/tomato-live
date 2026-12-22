
import { Request, Response } from "express";
import { pool } from "../config/database.js";
import { AuthenticatedRequest } from "../middleware/auth.middleware.js";

export async function getRestaurantOrders(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const restaurantId = authReq.user!.userId;

        const result = await pool.query(
            `SELECT
        o.id,
        o.status,
        o.delivery_address,
        o.total_amount,
        o.created_at,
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
      WHERE o.restaurant_id = $1
      GROUP BY o.id
      ORDER BY o.created_at DESC`,
            [restaurantId]
        );

        res.status(200).json({
            message: "Restaurant orders retrieved successfully",
            orders: result.rows
        });
    } catch (error) {
        console.error("Get restaurant orders error:", error);
        res.status(500).json({
            message: "Unable to retrieve restaurant orders"
        });
    }
}

export async function updateOrderDecision(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const restaurantId = authReq.user!.userId;
        const orderId = req.params.orderId;

        if (typeof orderId !== "string") {
            res.status(400).json({ message: "Invalid order ID" });
            return;
        }
        const { action } = req.body;

        if (!["accept", "reject"].includes(action)) {
            res.status(400).json({
                message: "Action must be accept or reject"
            });
            return;
        }

        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
            res.status(400).json({ message: "Invalid order ID" });
            return;
        }

        const newStatus = action === "accept" ? "accepted" : "rejected";

        // Atomic update: only one request can change a pending order.
        const result = await pool.query(
            `UPDATE orders
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       AND restaurant_id = $3
       AND status = 'pending_restaurant'
       RETURNING id, status, total_amount, updated_at`,
            [newStatus, orderId, restaurantId]
        );

        if (result.rows.length === 0) {
            const existingOrder = await pool.query(
                `SELECT status FROM orders
         WHERE id = $1 AND restaurant_id = $2`,
                [orderId, restaurantId]
            );

            if (existingOrder.rows.length === 0) {
                res.status(404).json({ message: "Order not found" });
                return;
            }

            res.status(409).json({
                message: "Order has already been processed",
                currentStatus: existingOrder.rows[0].status
            });
            return;
        }

        res.status(200).json({
            message: `Order ${action}ed successfully`,
            order: result.rows[0]
        });

    } catch (error) {
        console.error("Order decision error:", error);
        res.status(500).json({
            message: "Unable to process order decision"
        });
    }
}

export async function updatePreparationStatus(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const restaurantId = authReq.user!.userId;
        const orderId = req.params.orderId;
        const { status } = req.body;

        if (typeof orderId !== "string") {
            res.status(400).json({ message: "Invalid order ID" });
            return;
        }

        const transitions: Record<string, string> = {
            preparing: "accepted",
            ready_for_pickup: "preparing"
        };

        if (!transitions[status]) {
            res.status(400).json({
                message: "Status must be preparing or ready_for_pickup"
            });
            return;
        }

        const result = await pool.query(
            `UPDATE orders
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       AND restaurant_id = $3
       AND status = $4
       RETURNING id, status, total_amount, updated_at`,
            [status, orderId, restaurantId, transitions[status]]
        );

        if (result.rows.length === 0) {
            res.status(409).json({
                message: "Order not found or invalid status transition"
            });
            return;
        }

        res.status(200).json({
            message: "Order status updated successfully",
            order: result.rows[0]
        });

    } catch (error) {
        console.error("Preparation status error:", error);
        res.status(500).json({
            message: "Unable to update order status"
        });
    }
}
