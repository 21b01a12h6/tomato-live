
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { pool } from "../config/database.js";

export type UserRole =
    | "customer"
    | "restaurant"
    | "rider"
    | "admin";

export interface AuthenticatedRequest extends Request {
    user?: {
        userId: string;
        role: UserRole;
    };
}

const JWT_SECRET: string = process.env.JWT_SECRET || "";

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from environment variables");
}

const validRoles: UserRole[] = [
    "customer",
    "restaurant",
    "rider",
    "admin"
];

export async function authenticateToken(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    const authReq = req as AuthenticatedRequest;
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.status(401).json({
            message: "Authentication token required"
        });
        return;
    }

    const token = authHeader.slice(7);

    try {
        const decoded = jwt.verify(token, JWT_SECRET);

        if (
            typeof decoded === "string" ||
            !("userId" in decoded) ||
            !("role" in decoded) ||
            typeof decoded.userId !== "string" ||
            typeof decoded.role !== "string" ||
            !validRoles.includes(decoded.role as UserRole)
        ) {
            res.status(401).json({
                message: "Invalid authentication token"
            });
            return;
        }

        // Verify that the user still exists and is active.
        const result = await pool.query(
            `SELECT id, role
             FROM users
             WHERE id = $1
               AND is_active = TRUE`,
            [decoded.userId]
        );

        if (
            result.rows.length === 0 ||
            result.rows[0].role !== decoded.role
        ) {
            res.status(401).json({
                message: "User is inactive or unauthorized"
            });
            return;
        }

        authReq.user = {
            userId: decoded.userId,
            role: decoded.role as UserRole
        };

        next();

    } catch (error) {
        console.error("Authentication error:", error);

        res.status(401).json({
            message: "Invalid or expired authentication token"
        });
    }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
    return (
        req: Request,
        res: Response,
        next: NextFunction
    ): void => {
        const authReq = req as AuthenticatedRequest;

        if (!authReq.user) {
            res.status(401).json({
                message: "Authentication required"
            });
            return;
        }

        if (!allowedRoles.includes(authReq.user.role)) {
            res.status(403).json({
                message: "You do not have permission to access this resource"
            });
            return;
        }

        next();
    };
}
