
import Redis from "ioredis";
import dotenv from "dotenv";

dotenv.config();

const redisUrl = process.env.REDIS_URL;

export const redis = redisUrl
    ? new Redis(redisUrl, {
        maxRetriesPerRequest: null,
    })
    : new Redis({
        host: process.env.REDIS_HOST || "127.0.0.1",
        port: Number(process.env.REDIS_PORT) || 6379,
        maxRetriesPerRequest: null,
    });

redis.on("connect", () => {
    console.log("Redis connected successfully");
});

redis.on("error", (error) => {
    console.error("Redis connection error:", error.message);
});

export async function testRedisConnection(): Promise<void> {
    const result = await redis.ping();
    console.log("Redis connection test:", result);
}
