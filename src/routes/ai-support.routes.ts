
import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import {
    orderSupportController,
    askOrderQuestionController
} from "../controllers/ai-support.controller.js";

const router = Router();

router.get("/:orderId", authenticateToken, orderSupportController);

router.post(
    "/:orderId/ask",
    authenticateToken,
    askOrderQuestionController
);

export default router;
