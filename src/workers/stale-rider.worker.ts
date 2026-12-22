import { pool } from "../config/database.js";

const STALE_LOCATION_SECONDS = 60;
const CHECK_INTERVAL_MS = 15_000;

async function markStaleRidersOffline(): Promise<void> {
    try {
        const result = await pool.query(
            `UPDATE rider_profiles
             SET is_online = FALSE,
                 is_available = FALSE,
                 updated_at = NOW()
             WHERE is_online = TRUE
               AND (
                   last_location_at IS NULL
                   OR last_location_at <
                      NOW() - ($1 * INTERVAL '1 second')
               )
             RETURNING rider_id`,
            [STALE_LOCATION_SECONDS]
        );

        if (result.rows.length > 0) {
            for (const rider of result.rows) {
                console.log(
                    `Rider ${rider.rider_id} marked offline: GPS inactive for over 60 seconds.`
                );
            }
        }

    } catch (error) {
        console.error(
            "Stale rider detection failed:",
            error
        );
    }
}

// Run once at startup.
void markStaleRidersOffline();

// Check every 15 seconds.
const staleRiderInterval = setInterval(() => {
    void markStaleRidersOffline();
}, CHECK_INTERVAL_MS);

console.log("Stale rider detection worker initialized");

// Prevent accidental unused-variable removal and allow clean shutdown.
process.on("SIGTERM", () => {
    clearInterval(staleRiderInterval);
});

process.on("SIGINT", () => {
    clearInterval(staleRiderInterval);
});