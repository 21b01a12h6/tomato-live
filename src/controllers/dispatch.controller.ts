
import { Request, Response } from "express";
import { z } from "zod";
import { dispatchOrder } from "../services/dispatch.service.js";

const orderIdSchema = z.string().uuid();

export async function dispatchOrderController(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const validation = orderIdSchema.safeParse(req.params.orderId);

        if (!validation.success) {
            res.status(400).json({
                message: "Invalid order ID"
            });
            return;
        }

        const result = await dispatchOrder(validation.data);

        if (!result.success) {
            res.status(409).json(result);
            return;
        }

        res.status(200).json(result);
    } catch (error) {
        console.error("Dispatch error:", error);

        res.status(500).json({
            message: "Failed to dispatch order"
        });
    }
}
