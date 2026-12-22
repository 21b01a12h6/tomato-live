
import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { getOrderETA } from "../controllers/eta.controller.js";

const router = Router();

router.get(
    "/:orderId",
    authenticateToken,
    getOrderETA
);

export default router;
