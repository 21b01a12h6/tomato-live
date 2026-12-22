
import { Queue } from "bullmq";
import { redis } from "./redis.js";

export const dispatchQueue = new Queue("order-dispatch", {
    connection: redis,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: "exponential",
            delay: 1000,
        },
        removeOnComplete: 1000,
        removeOnFail: 2000,
    },
});

dispatchQueue.on("error", (error) => {
    console.error("Dispatch queue error:", error);
});

console.log("Order dispatch queue initialized");
