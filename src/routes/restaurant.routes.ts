
import { Router } from "express";
import {
    getRestaurantOrders,
    updateOrderDecision,
    updatePreparationStatus
} from "../controllers/restaurant.controller.js";

import {
    authenticateToken,
    authorizeRoles
} from "../middleware/auth.middleware.js";



const router = Router();

router.get(
    "/orders",
    authenticateToken,
    authorizeRoles("restaurant"),
    getRestaurantOrders
);

router.patch(
    "/orders/:orderId/decision",
    authenticateToken,
    authorizeRoles("restaurant"),
    updateOrderDecision
);

router.patch(
    "/orders/:orderId/status",
    authenticateToken,
    authorizeRoles("restaurant"),
    updatePreparationStatus
);

export default router;
