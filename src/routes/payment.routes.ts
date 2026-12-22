
import { Router } from "express";
import express from "express";
import { handlePaymentWebhook } from "../controllers/payment.controller.js";

const router = Router();

router.post(
    "/webhook",
    express.raw({ type: "application/json" }),
    handlePaymentWebhook
);

export default router;
