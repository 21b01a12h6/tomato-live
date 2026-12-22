
import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { pool } from "../config/database.js";
import { calculateOrderETA } from "../services/eta.service.js";

export async function getOrderETA(
    req: AuthenticatedRequest,
    res: Response
): Promise<void> {
    try {
        const user = req.user;

        if (!user) {
            res.status(401).json({
                message: "Authentication required"
            });
            return;
        }

        const orderId = req.params.orderId;

        if (typeof orderId !== "string") {
            res.status(400).json({
                message: "Invalid order ID"
            });
            return;
        }

        const accessResult = await pool.query(
            `
            SELECT id
            FROM orders
            WHERE id = $1
              AND (
                  customer_id = $2
                  OR rider_id = $2
              )
            `,
            [orderId, user.userId]
        );

        if (accessResult.rows.length === 0) {
            res.status(404).json({
                message: "Order not found"
            });
            return;
        }

        const eta = await calculateOrderETA(orderId);

        if (!eta) {
            res.status(409).json({
                message: "ETA is not available for this order yet"
            });
            return;
        }

        res.status(200).json({
            message: "Order ETA calculated successfully",
            eta
        });
    } catch (error) {
        console.error("Get order ETA error:", error);

        res.status(500).json({
            message: "Failed to calculate order ETA"
        });
    }
}
