
import { pool } from "../config/database.js";

interface CreateOrderInput {
    customerId: string;
    restaurantId: string;
    deliveryAddress: string;
    deliveryLatitude?: number;
    deliveryLongitude?: number;
    idempotencyKey: string;
    items: {
        menuItemId: string;
        quantity: number;
    }[];
}

export async function createOrder(input: CreateOrderInput) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Check whether this request was already processed.
        const existingOrder = await client.query(
            `SELECT * FROM orders
       WHERE customer_id = $1 AND idempotency_key = $2`,
            [input.customerId, input.idempotencyKey]
        );

        if (existingOrder.rows.length > 0) {
            await client.query("COMMIT");
            return existingOrder.rows[0];
        }

        // Verify the restaurant.
        const restaurant = await client.query(
            `SELECT id FROM users
       WHERE id = $1 AND role = 'restaurant' AND is_active = TRUE`,
            [input.restaurantId]
        );

        if (restaurant.rows.length === 0) {
            throw new Error("Restaurant not found or inactive");
        }

        // Fetch actual menu prices from the database.
        const menuResult = await client.query(
            `SELECT id, item_name, price
       FROM menu_items
       WHERE restaurant_id = $1 AND is_available = TRUE
       AND id = ANY($2::uuid[])
       FOR SHARE`,
            [
                input.restaurantId,
                input.items.map(item => item.menuItemId)
            ]
        );

        if (menuResult.rows.length !== input.items.length) {
            throw new Error("One or more menu items are invalid or unavailable");
        }

        const menuMap = new Map(
            menuResult.rows.map(item => [item.id, item])
        );

        let totalAmount = 0;

        for (const item of input.items) {
            const menuItem = menuMap.get(item.menuItemId);

            if (!menuItem || !Number.isInteger(item.quantity) || item.quantity < 1) {
                throw new Error("Invalid menu item or quantity");
            }

            totalAmount += Number(menuItem.price) * item.quantity;
        }

        const orderResult = await client.query(
            `INSERT INTO orders (
        customer_id, restaurant_id, delivery_address,
        delivery_latitude, delivery_longitude,
        total_amount, idempotency_key
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
            [
                input.customerId,
                input.restaurantId,
                input.deliveryAddress,
                input.deliveryLatitude ?? null,
                input.deliveryLongitude ?? null,
                totalAmount,
                input.idempotencyKey
            ]
        );

        const order = orderResult.rows[0];

        for (const item of input.items) {
            const menuItem = menuMap.get(item.menuItemId)!;

            await client.query(
                `INSERT INTO order_items (
          order_id, menu_item_id, item_name, quantity, unit_price
        )
        VALUES ($1, $2, $3, $4, $5)`,
                [
                    order.id,
                    menuItem.id,
                    menuItem.item_name,
                    item.quantity,
                    menuItem.price
                ]
            );
        }

        await client.query("COMMIT");
        return order;

    } catch (error) {
        await client.query("ROLLBACK");

        const dbError = error as { code?: string };

        // Handle simultaneous requests with the same idempotency key.
        if (dbError.code === "23505") {
            const existingOrder = await pool.query(
                `SELECT * FROM orders
         WHERE customer_id = $1 AND idempotency_key = $2`,
                [input.customerId, input.idempotencyKey]
            );

            if (existingOrder.rows.length > 0) {
                return existingOrder.rows[0];
            }
        }

        throw error;
    } finally {
        client.release();
    }
}
