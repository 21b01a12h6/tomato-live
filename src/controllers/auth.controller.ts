
import { Request, Response } from "express";
import { z } from "zod";
import { loginUser, registerUser } from "../services/auth.service.js";

const registerSchema = z.object({
    fullName: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(255),
    phone: z.string().trim().min(10).max(20).optional(),
    password: z.string().min(8).max(72),
    role: z.enum(["customer", "restaurant", "rider"]).default("customer"),
});

const loginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
});

export async function register(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const input = registerSchema.parse(req.body);

        const user = await registerUser(input);

        res.status(201).json({
            message: "Registration successful",
            user,
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({
                message: "Invalid registration details",
                errors: error.issues,
            });
            return;
        }

        if (
            error instanceof Error &&
            error.message === "Email already registered"
        ) {
            res.status(409).json({ message: error.message });
            return;
        }

        console.error("Registration error:", error);
        res.status(500).json({ message: "Registration failed" });
    }
}

export async function login(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const input = loginSchema.parse(req.body);

        const result = await loginUser(input.email, input.password);

        res.status(200).json({
            message: "Login successful",
            ...result,
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            res.status(400).json({
                message: "Invalid login details",
                errors: error.issues,
            });
            return;
        }

        if (
            error instanceof Error &&
            error.message === "Invalid email or password"
        ) {
            res.status(401).json({ message: error.message });
            return;
        }

        console.error("Login error:", error);
        res.status(500).json({ message: "Login failed" });
    }
}
