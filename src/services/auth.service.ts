import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../config/database.js";

const JWT_SECRET: string = process.env.JWT_SECRET || "";

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from environment variables");
}

interface RegisterInput {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role?: "customer" | "restaurant" | "rider";
}

export async function registerUser(input: RegisterInput) {
    const client = await pool.connect();

    try {
        const email = input.email.trim().toLowerCase();
        const role = input.role || "customer";

        await client.query("BEGIN");

        const existingUser = await client.query(
            "SELECT id FROM users WHERE LOWER(email) = $1",
            [email]
        );

        if (existingUser.rows.length > 0) {
            throw new Error("Email already registered");
        }

        const passwordHash = await bcrypt.hash(input.password, 12);

        const result = await client.query(
            `INSERT INTO users
                (full_name, email, phone, password_hash, role)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, full_name, email, phone, role, created_at`,
            [
                input.fullName,
                email,
                input.phone || null,
                passwordHash,
                role
            ]
        );

        const user = result.rows[0];

        // Automatically create a rider profile for every new rider.
        // rider_capacity defaults to 2 in the database.
        if (role === "rider") {
            await client.query(
                `INSERT INTO rider_profiles (rider_id)
                 VALUES ($1)`,
                [user.id]
            );
        }

        await client.query("COMMIT");

        return user;

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
}

export async function loginUser(emailInput: string, password: string) {
    const email = emailInput.trim().toLowerCase();

    const result = await pool.query(
        `SELECT id, full_name, email, password_hash, role, is_active
         FROM users
         WHERE LOWER(email) = $1`,
        [email]
    );

    const user = result.rows[0];

    if (!user || !user.is_active) {
        throw new Error("Invalid email or password");
    }

    const passwordMatches = await bcrypt.compare(
        password,
        user.password_hash
    );

    if (!passwordMatches) {
        throw new Error("Invalid email or password");
    }

    const token = jwt.sign(
        { userId: user.id, role: user.role },
        JWT_SECRET,
        { expiresIn: "1d" }
    );

    return {
        token,
        user: {
            id: user.id,
            fullName: user.full_name,
            email: user.email,
            role: user.role,
        },
    };
}