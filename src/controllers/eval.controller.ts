
import { Request, Response } from "express";
import { z } from "zod";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomUUID } from "crypto";
import { pool } from "../config/database.js";

const JWT_SECRET: string = process.env.JWT_SECRET || "";
const evalActorsSchema = z.object({
    riders: z.number().int().min(0).max(100),
    restaurants: z.number().int().min(0).max(50),
    customers: z.number().int().min(0).max(200),
    near: z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180)
    }),
    rider_capacity: z.number().int().min(1).max(10).default(2)
});

export async function createEvalActors(
    req: Request,
    res: Response
): Promise<void> {
    if (process.env.ENABLE_EVAL_ACTORS !== "true") {
        res.status(404).json({ message: "Not found" });
        return;
    }

    if (!JWT_SECRET) {
        res.status(500).json({
            message: "JWT_SECRET is not configured"
        });
        return;
    }

    const validation = evalActorsSchema.safeParse(req.body);

    if (!validation.success) {
        res.status(400).json({
            message: "Invalid evaluation actor details",
            errors: validation.error.issues
        });
        return;
    }

    const {
        riders,
        restaurants,
        customers,
        near,
        rider_capacity
    } = validation.data;

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const result = {
            riders: [] as {
                id: string;
                token: string;
                capacity: number;
            }[],
            restaurants: [] as {
                id: string;
                token: string;
            }[],
            customers: [] as {
                id: string;
                token: string;
            }[]
        };

        async function createActor(
            role: "rider" | "restaurant" | "customer",
            index: number
        ) {
            const uniqueId = randomUUID();
            const email = `eval.${role}.${uniqueId}@tomato.local`;
            const password = randomUUID() + "Aa1!";
            const passwordHash = await bcrypt.hash(password, 12);

            const userResult = await client.query(
                `INSERT INTO users
                    (full_name, email, password_hash, role, is_active)
                 VALUES ($1, $2, $3, $4, TRUE)
                 RETURNING id`,
                [
                    `Evaluation ${role} ${index + 1}`,
                    email,
                    passwordHash,
                    role
                ]
            );

            const id = userResult.rows[0].id;

            const token = jwt.sign(
                { userId: id, role },
                JWT_SECRET,
                { expiresIn: "1d" }
            );

            if (role === "rider") {
                const offset = index * 0.0001;

                await client.query(
                    `INSERT INTO rider_profiles (
                        rider_id,
                        is_online,
                        is_available,
                        rider_capacity,
                        current_location,
                        last_location_at
                    )
                    VALUES (
                        $1, TRUE, TRUE, $2,
                        ST_SetSRID(
                            ST_MakePoint($3, $4), 4326
                        )::geography,
                        NOW()
                    )`,
                    [
                        id,
                        rider_capacity,
                        near.lng + offset,
                        near.lat + offset
                    ]
                );

                result.riders.push({
                    id,
                    token,
                    capacity: rider_capacity
                });
            }

            if (role === "restaurant") {
                await client.query(
                    `INSERT INTO restaurant_profiles (restaurant_id)
                     VALUES ($1)`,
                    [id]
                );

                result.restaurants.push({ id, token });
            }

            if (role === "customer") {
                result.customers.push({ id, token });
            }
        }

        for (let i = 0; i < riders; i++) {
            await createActor("rider", i);
        }

        for (let i = 0; i < restaurants; i++) {
            await createActor("restaurant", i);
        }

        for (let i = 0; i < customers; i++) {
            await createActor("customer", i);
        }

        await client.query("COMMIT");

        res.status(201).json(result);

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Evaluation actor creation error:", error);

        res.status(500).json({
            message: "Unable to create evaluation actors"
        });

    } finally {
        client.release();
    }
}
