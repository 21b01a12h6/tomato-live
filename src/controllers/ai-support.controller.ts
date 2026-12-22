import { answerOrderQuestion } from "../services/ai-support.service.js";
import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { getOrderSupportInformation } from "../services/ai-support.service.js";

export async function orderSupportController(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const orderId = req.params.orderId;

        if (typeof orderId !== "string") {
            res.status(400).json({
                message: "Invalid order ID"
            });
            return;
        }

        if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) {
            res.status(400).json({
                message: "Invalid order ID"
            });
            return;
        }

        const support = await getOrderSupportInformation(
            orderId,
            authReq.user!.userId
        );

        if (!support) {
            res.status(404).json({
                message: "Order not found"
            });
            return;
        }

        res.status(200).json({
            message: "Order support information retrieved successfully",
            support
        });

    } catch (error) {
        console.error("AI order support error:", error);

        res.status(500).json({
            message: "Unable to retrieve order support information"
        });
    }
}

export async function askOrderQuestionController(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const authReq = req as AuthenticatedRequest;
        const orderId = req.params.orderId;
        const question = req.body?.question;

        if (
            typeof orderId !== "string" ||
            !/^[0-9a-f-]{36}$/i.test(orderId)
        ) {
            res.status(400).json({ message: "Invalid order ID" });
            return;
        }

        if (
            typeof question !== "string" ||
            question.trim().length < 3 ||
            question.length > 500
        ) {
            res.status(400).json({
                message: "Please provide a valid question (3–500 characters)"
            });
            return;
        }

        const result = await answerOrderQuestion(
            orderId,
            authReq.user!.userId,
            question
        );

        if (!result) {
            res.status(404).json({ message: "Order not found" });
            return;
        }

        res.status(200).json({
            message: "Order question answered successfully",
            support: result
        });
    } catch (error) {
        console.error("Order question error:", error);
        res.status(500).json({
            message: "Unable to answer order question"
        });
    }
}
