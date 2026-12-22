
import dotenv from "dotenv";
import { createServer } from "http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";

import app from "./app.js";

import "./workers/stale-rider.worker.js";
import "./workers/dispatch.worker.js";

import { setSocketServer } from "./config/socket.js";

import {
    testDatabaseConnection,
    pool,
} from "./config/database.js";

import {
    testRedisConnection,
    redis,
} from "./config/redis.js";

dotenv.config();

const httpServer = createServer(app);

export const io = new Server(httpServer, {
    cors: {
        origin: process.env.CLIENT_URL || "*",
        methods: ["GET", "POST"],
    },
});

setSocketServer(io);

// Authenticate every Socket.IO connection
io.use(async (socket, next) => {
    try {
        const token = socket.handshake.auth.token;

        if (!token || typeof token !== "string") {
            return next(new Error("Authentication token required"));
        }

        const secret = process.env.JWT_SECRET;

        if (!secret) {
            return next(new Error("JWT_SECRET is missing"));
        }

        const decoded = jwt.verify(token, secret);

        if (typeof decoded === "string") {
            return next(new Error("Invalid authentication token"));
        }

        const userId = decoded.userId;
        const role = decoded.role;

        if (
            typeof userId !== "string" ||
            !["customer", "restaurant", "rider", "admin"].includes(
                String(role)
            )
        ) {
            return next(new Error("Invalid token payload"));
        }

        const result = await pool.query(
            `SELECT id, role
             FROM users
             WHERE id = $1
               AND is_active = TRUE`,
            [userId]
        );

        if (
            result.rows.length === 0 ||
            result.rows[0].role !== role
        ) {
            return next(new Error("User is inactive or unauthorized"));
        }

        socket.data.user = {
            userId,
            role,
        };

        next();

    } catch (error) {
        console.error("Socket authentication failed:", error);
        next(new Error("Invalid or expired authentication token"));
    }
});

io.on("connection", (socket) => {
    const user = socket.data.user;

    console.log(
        `Socket connected: ${socket.id}, User: ${user.userId}`
    );

    socket.on("order:join", async (orderId: string, callback) => {
        try {
            if (
                typeof orderId !== "string" ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)
            ) {
                return callback?.({
                    success: false,
                    message: "Invalid order ID",
                });
            }

            const result = await pool.query(
                `SELECT id
                 FROM orders
                 WHERE id = $1
                   AND (
                       customer_id = $2
                       OR rider_id = $2
                   )`,
                [orderId, user.userId]
            );

            if (result.rows.length === 0) {
                return callback?.({
                    success: false,
                    message: "You are not authorized to track this order",
                });
            }

            await socket.join(`order:${orderId}`);

            callback?.({
                success: true,
                message: "Joined order tracking room",
                orderId,
            });

        } catch (error) {
            console.error("Order room join error:", error);

            callback?.({
                success: false,
                message: "Unable to join tracking room",
            });
        }
    });

    socket.on("order:leave", async (orderId: string) => {
        if (typeof orderId === "string") {
            await socket.leave(`order:${orderId}`);
        }
    });

    socket.on("disconnect", () => {
        console.log(`Socket disconnected: ${socket.id}`);
    });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
    try {
        await testDatabaseConnection();
        await testRedisConnection();

        httpServer.listen(PORT, () => {
            console.log(`Tomato Live API running on port ${PORT}`);
            console.log("Socket.IO server is ready");
        });

    } catch (error) {
        console.error("Failed to start server:", error);
        await pool.end();
        redis.disconnect();
        process.exit(1);
    }
}

startServer();
