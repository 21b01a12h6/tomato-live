import request from "supertest";
import app from "../app.js";
import { pool } from "../config/database.js";
import { redis } from "../config/redis.js";
import { dispatchQueue } from "../config/dispatch.queue.js";

describe("Tomato Live API", () => {
    afterAll(async () => {
        await dispatchQueue.close();
        await redis.quit();
        await pool.end();
    });

    it("should return API running status", async () => {
        const response = await request(app).get("/");

        expect(response.status).toBe(200);
        expect(response.body.status).toBe("success");
        expect(response.body.message).toBe(
            "Tomato Live API is running!"
        );
    });
});