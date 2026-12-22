
import { pool } from "../config/database.js";
import { calculateOrderETA } from "./eta.service.js";

const DELAY_THRESHOLDS_MINUTES: Record<string, number> = {
    pending_restaurant: 10,
    accepted: 30,
    preparing: 30,
    ready_for_pickup: 15,
    assigned: 60,
    picked_up: 60
};

function classifyDelayRisk(
    status: string,
    createdAt: Date | string
) {
    const threshold = DELAY_THRESHOLDS_MINUTES[status];

    if (threshold === undefined) {
        return {
            classification: "not_applicable",
            orderAgeMinutes: null,
            message: "Delay assessment is not applicable to this order status."
        };
    }

    const orderAgeMinutes = Math.max(
        0,
        Math.floor(
            (Date.now() - new Date(createdAt).getTime()) / 60000
        )
    );

    if (!Number.isFinite(orderAgeMinutes)) {
        return {
            classification: "unable_to_assess",
            orderAgeMinutes: null,
            message: "Order timing information is unavailable."
        };
    }

    if (orderAgeMinutes >= threshold * 2) {
        return {
            classification: "high_delay_risk",
            orderAgeMinutes,
            message: "This order has exceeded twice its provisional time threshold. A delay may have occurred."
        };
    }

    if (orderAgeMinutes >= threshold) {
        return {
            classification: "potential_delay",
            orderAgeMinutes,
            message: "This order has exceeded its provisional time threshold. Please monitor its progress."
        };
    }

    return {
        classification: "on_track",
        orderAgeMinutes,
        message: "The order has not exceeded its provisional time threshold."
    };
}

export async function getOrderSupportInformation(
    orderId: string,
    customerId: string
) {
    const result = await pool.query(
        `SELECT
            o.id AS order_id,
            o.status,
            o.total_amount,
            o.delivery_address,
            o.created_at,
            o.assigned_at,

            restaurant.full_name AS restaurant_name,

            rider.full_name AS rider_name,

            rp.is_online AS rider_online,
            rp.last_location_at AS rider_last_location,

            ST_Y(rp.current_location::geometry) AS rider_latitude,
            ST_X(rp.current_location::geometry) AS rider_longitude,

            COALESCE(
                json_agg(
                    json_build_object(
                        'item_name', oi.item_name,
                        'quantity', oi.quantity,
                        'unit_price', oi.unit_price
                    )
                ) FILTER (WHERE oi.id IS NOT NULL),
                '[]'
            ) AS items

        FROM orders o

        JOIN users restaurant
            ON restaurant.id = o.restaurant_id

        LEFT JOIN users rider
            ON rider.id = o.rider_id

        LEFT JOIN rider_profiles rp
            ON rp.rider_id = o.rider_id

        LEFT JOIN order_items oi
            ON oi.order_id = o.id

        WHERE o.id = $1
          AND o.customer_id = $2

        GROUP BY
            o.id,
            restaurant.full_name,
            rider.full_name,
            rp.is_online,
            rp.last_location_at,
            rp.current_location`,
        [orderId, customerId]
    );

    if (result.rows.length === 0) {
        return null;
    }

    const order = result.rows[0];

    let eta = null;

    if (["assigned", "picked_up"].includes(order.status)) {
        eta = await calculateOrderETA(orderId);
    }

    const trackingStartTime =
        ["assigned", "picked_up"].includes(order.status)
            ? order.assigned_at
            : order.created_at;

    const delayAssessment = classifyDelayRisk(
        order.status,
        trackingStartTime
    );

    let delayMessage = "No delay information available.";

    if (order.status === "pending_restaurant") {
        delayMessage = "The restaurant has not accepted the order yet.";
    } else if (order.status === "accepted") {
        delayMessage = "The restaurant has accepted your order.";
    } else if (order.status === "preparing") {
        delayMessage = "The restaurant is preparing your order.";
    } else if (order.status === "ready_for_pickup") {
        delayMessage = "Your order is ready and waiting for rider assignment.";
    } else if (
        order.status === "assigned" ||
        order.status === "picked_up"
    ) {
        delayMessage = "Your order is assigned to a delivery rider.";
    } else if (order.status === "delivered") {
        delayMessage = "Your order has been delivered.";
    } else if (order.status === "cancelled") {
        delayMessage = "Your order has been cancelled.";
    } else if (order.status === "rejected") {
        delayMessage = "The restaurant rejected your order.";
    }

    if (
        ["assigned", "picked_up"].includes(order.status) &&
        eta === null
    ) {
        delayMessage =
            "Your rider's location has not updated recently. A reliable delivery estimate is temporarily unavailable.";
    }

    return {
        orderId: order.order_id,
        status: order.status,
        restaurant: order.restaurant_name,
        rider: order.rider_name
            ? {
                name: order.rider_name,
                isOnline: order.rider_online,
                lastLocationAt: order.rider_last_location,
                latitude: order.rider_latitude,
                longitude: order.rider_longitude
            }
            : null,
        deliveryAddress: order.delivery_address,
        totalAmount: Number(order.total_amount),
        items: order.items,
        eta,
        supportMessage: delayMessage,
        delayAssessment
    };
}

export async function answerOrderQuestion(
    orderId: string,
    customerId: string,
    question: string
) {
    const support = await getOrderSupportInformation(
        orderId,
        customerId
    );

    if (!support) {
        return null;
    }

    const q = question.trim().toLowerCase();

    let answer = "";

    if (/when|eta|arriv|deliver|how long/.test(q)) {
        if (support.eta) {
            answer = `Your estimated delivery time is approximately ${support.eta.estimatedMinutes} minutes.`;
        } else {
            answer = support.supportMessage;
        }
    } else if (/late|delay|slow/.test(q)) {
        answer = `${support.delayAssessment.message} ${support.supportMessage}`;
    } else if (/where|location|track|rider/.test(q)) {
        if (support.eta) {
            answer = `Your order is being delivered by ${support.rider?.name ?? "your rider"}. Estimated distance remaining: ${support.eta.distanceKm} km.`;
        } else {
            answer = support.supportMessage;
        }
    } else if (/item|food|ordered|menu/.test(q)) {
        answer = "Your order contains: " +
            support.items.map((item: {
                quantity: number;
                item_name: string;
            }) =>
                `${item.quantity} x ${item.item_name}`
            )
    } else if (/status|progress/.test(q)) {
        answer = `Your current order status is ${support.status}.`;
    } else if (/price|amount|cost|total/.test(q)) {
        answer = `Your order total is ₹${support.totalAmount}.`;
    } else {
        answer = "I can help with your order status, delivery time, rider location, delays, ordered items, and total amount. Please ask me about one of these.";
    }

    return {
        orderId: support.orderId,
        question,
        answer
    };
}
