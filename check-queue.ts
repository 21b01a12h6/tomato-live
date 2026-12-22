import { dispatchQueue } from "./src/config/dispatch.queue.js";

async function checkQueue() {
    try {
        const counts = await dispatchQueue.getJobCounts(
            "waiting",
            "active",
            "delayed",
            "completed",
            "failed"
        );

        console.log("Dispatch Queue Status:");
        console.log(counts);
    } catch (error) {
        console.error("Queue check failed:", error);
    } finally {
        await dispatchQueue.close();
    }
}

checkQueue();