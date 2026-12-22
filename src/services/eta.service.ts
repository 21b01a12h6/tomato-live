
import { pool } from "../config/database.js";

const AVERAGE_SPEED_KMH = 20;
const ROAD_DISTANCE_FACTOR = 1.3;
const EXTRA_MINUTES = 5;

interface EtaResult {
    orderId: string;
    status: string;
    distanceKm: number;
    estimatedMinutes: number;
    estimatedArrival: string;
}

export async function calculateOrderETA(
    orderId: string
): Promise<EtaResult | null> {
    const result = await pool.query(
        `
        SELECT
            o.id AS order_id,
            o.status,
            CASE
                WHEN o.status = 'picked_up' THEN
                    ST_Distance(
                        rp.current_location,
                        ST_SetSRID(
                            ST_MakePoint(
                                o.delivery_longitude,
                                o.delivery_latitude
                            ),
                            4326
                        )::geography
                    ) / 1000.0
                ELSE
                    (
                        ST_Distance(
                            rp.current_location,
                            restaurant.current_location
                        )
                        +
                        ST_Distance(
                            restaurant.current_location,
                            ST_SetSRID(
                                ST_MakePoint(
                                    o.delivery_longitude,
                                    o.delivery_latitude
                                ),
                                4326
                            )::geography
                        )
                    ) / 1000.0
            END AS distance_km
        FROM orders o
        JOIN rider_profiles rp
            ON rp.rider_id = o.rider_id
        JOIN restaurant_profiles restaurant
            ON restaurant.restaurant_id = o.restaurant_id
        WHERE o.id = $1
          AND o.rider_id IS NOT NULL
          AND rp.current_location IS NOT NULL
          AND rp.last_location_at IS NOT NULL
          AND rp.last_location_at >= NOW() - INTERVAL '30 seconds'
          AND restaurant.current_location IS NOT NULL
          AND o.delivery_latitude IS NOT NULL
          AND o.delivery_longitude IS NOT NULL
          AND o.status IN ('assigned', 'picked_up')
        `,
        [orderId]
    );

    if (result.rows.length === 0) {
        return null;
    }

    const order = result.rows[0];

    const straightDistanceKm = Number(order.distance_km);

    const estimatedDistanceKm =
        straightDistanceKm * ROAD_DISTANCE_FACTOR;

    const travelMinutes =
        (estimatedDistanceKm / AVERAGE_SPEED_KMH) * 60;

    const estimatedMinutes = Math.ceil(
        travelMinutes + EXTRA_MINUTES
    );

    const estimatedArrival = new Date(
        Date.now() + estimatedMinutes * 60_000
    ).toISOString();

    return {
        orderId: order.order_id,
        status: order.status,
        distanceKm: Number(estimatedDistanceKm.toFixed(2)),
        estimatedMinutes,
        estimatedArrival
    };
}
