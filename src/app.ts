
import paymentRoutes from "./routes/payment.routes.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";

import evalRoutes from "./routes/eval.routes.js";
import { setupSwagger } from "./docs/swagger.js";

import authRoutes from "./routes/auth.routes.js";
import orderRoutes from "./routes/order.routes.js";
import riderRoutes from "./routes/rider.routes.js";
import restaurantRoutes from "./routes/restaurant.routes.js";
import dispatchRoutes from "./routes/dispatch.routes.js";
import etaRoutes from "./routes/eta.routes.js";
import aiSupportRoutes from "./routes/ai-support.routes.js";

import {
    pool,
} from "./config/database.js";

import {
    redis,
} from "./config/redis.js";

import {
    authenticateToken,
    AuthenticatedRequest,
} from "./middleware/auth.middleware.js";

dotenv.config();

const app = express();

app.use(helmet());
app.use(cors());

// Payment webhook must come before express.json()
app.use("/api/payments", paymentRoutes);

app.use(express.json());

setupSwagger(app);

app.use("/api/eta", etaRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/riders", riderRoutes);
app.use("/api/dispatch", dispatchRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/support", aiSupportRoutes);
app.use("/api/eval", evalRoutes);

app.get("/", (_req, res) => {
    res.status(200).json({
        message: "Tomato Live API is running!",
        status: "success",
    });
});

app.get("/health", async (_req, res) => {
    try {
        await pool.query("SELECT 1");
        await redis.ping();

        res.status(200).json({
            status: "healthy",
            database: "connected",
            redis: "connected",
            socketIO: "enabled",
        });
    } catch (error) {
        console.error("Health check failed:", error);

        res.status(503).json({
            status: "unhealthy",
            message: "A required service is unavailable",
        });
    }
});

app.get(
    "/api/auth/me",
    authenticateToken,
    (req, res) => {
        const authReq = req as AuthenticatedRequest;

        res.status(200).json({
            message: "Authentication successful",
            user: authReq.user,
        });
    }
);

export default app;
