
import { Router, Response, NextFunction } from "express";
import {
    updateRiderAvailability,
    updateRiderLocation,
    getRiderOffers,
    respondToRiderOffer,
    updateRiderOrderStatus
} from "../controllers/rider.controller.js";

import {
    authenticateToken,
    authorizeRoles,
    AuthenticatedRequest
} from "../middleware/auth.middleware.js";

const router = Router();

// Ensure riders can only access their own rider ID.
function verifyRiderId(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
): void {
    if (!req.user || req.params.id !== req.user.userId) {
        res.status(403).json({
            message: "You can only access your own rider account"
        });
        return;
    }

    next();
}

// Existing availability route
router.patch(
    "/availability",
    authenticateToken,
    authorizeRoles("rider"),
    updateRiderAvailability
);

// Existing offer response route
router.patch(
    "/offers/:offerId/respond",
    authenticateToken,
    authorizeRoles("rider"),
    respondToRiderOffer
);

// Existing location route
router.patch(
    "/location",
    authenticateToken,
    authorizeRoles("rider"),
    updateRiderLocation
);

// Existing offers route
router.get(
    "/offers",
    authenticateToken,
    authorizeRoles("rider"),
    getRiderOffers
);

// Existing rider order status route
router.patch(
    "/orders/:orderId/status",
    authenticateToken,
    authorizeRoles("rider"),
    updateRiderOrderStatus
);

// Challenge-compatible: update rider location
router.post(
    "/:id/location",
    authenticateToken,
    authorizeRoles("rider"),
    verifyRiderId,
    updateRiderLocation
);

// Challenge-compatible: get rider offers
router.get(
    "/:id/offers",
    authenticateToken,
    authorizeRoles("rider"),
    verifyRiderId,
    getRiderOffers
);

// Challenge-compatible: accept an offer
router.post(
    "/:id/offers/:offerId/accept",
    authenticateToken,
    authorizeRoles("rider"),
    verifyRiderId,
    (req, _res, next) => {
        req.body = {
            ...(req.body || {}),
            action: "accept"
        };
        next();
    },
    respondToRiderOffer
);

export default router;
