
import { Router } from "express";

import {
    createOrderController,
    getOrderController,
    trackOrderController
} from "../controllers/order.controller.js";

import { getOrderETA } from "../controllers/eta.controller.js";

import {
    updateOrderDecision,
    updatePreparationStatus
} from "../controllers/restaurant.controller.js";

import {
    updateRiderOrderStatus
} from "../controllers/rider.controller.js";

import {
    authenticateToken,
    authorizeRoles,
    AuthenticatedRequest
} from "../middleware/auth.middleware.js";

const router = Router();

router.post(
    "/",
    authenticateToken,
    authorizeRoles("customer"),
    createOrderController
);

router.get(
    "/:orderId/track",
    authenticateToken,
    trackOrderController
);

router.get(
    "/:orderId/eta",
    authenticateToken,
    getOrderETA
);

router.get(
    "/:orderId",
    authenticateToken,
    getOrderController
);

router.post(
    "/:orderId/status",
    authenticateToken,
    (req, res) => {
        const authReq = req as AuthenticatedRequest;

        if (authReq.user?.role === "restaurant") {
            return updatePreparationStatus(authReq, res);
        }

        if (authReq.user?.role === "rider") {
            return updateRiderOrderStatus(authReq, res);
        }

        return res.status(403).json({
            message: "Only the assigned restaurant or rider can update this order status"
        });
    }
);

router.patch(
    "/:orderId/decision",
    authenticateToken,
    authorizeRoles("restaurant"),
    updateOrderDecision
);

export default router;
