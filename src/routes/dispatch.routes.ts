
import { Router } from "express";
import { dispatchOrderController } from "../controllers/dispatch.controller.js";
import {
    authenticateToken,
    authorizeRoles
} from "../middleware/auth.middleware.js";

const router = Router();

router.post(
    "/:orderId",
    authenticateToken,
    authorizeRoles("admin"),
    dispatchOrderController
);

export default router;
