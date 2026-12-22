
import { pool } from "../config/database.js";
import { answerOrderQuestion } from "../services/ai-support.service.js";

describe("AI Order Support", () => {
    const orderId = "95fc22d6-4fd9-401e-9647-b2ec79d02a22";
    const customerId = "96fc0c36-821b-439b-bd72-b6b8d7161f3e";

    it("should answer a question about ordered food", async () => {
        const result = await answerOrderQuestion(
            orderId,
            customerId,
            "What food did I order?"
        );

        expect(result).not.toBeNull();
        expect(result?.answer).toContain("Chicken Biryani");
    });

    it("should answer a question about order status", async () => {
        const orderResult = await pool.query(
            "SELECT status FROM orders WHERE id = $1 AND customer_id = $2",
            [orderId, customerId]
        );

        expect(orderResult.rows.length).toBe(1);

        const expectedStatus = String(orderResult.rows[0].status).toLowerCase();

        const result = await answerOrderQuestion(
            orderId,
            customerId,
            "What is my order status?"
        );

        expect(result).not.toBeNull();
        expect(result?.answer.toLowerCase()).toContain(expectedStatus);
    });

    it("should answer a question about total amount", async () => {
        const result = await answerOrderQuestion(
            orderId,
            customerId,
            "What is my total amount?"
        );

        expect(result).not.toBeNull();
        expect(result?.answer).toContain("220");
    });

    it("should return null for another customer's order", async () => {
        const result = await answerOrderQuestion(
            orderId,
            "00000000-0000-0000-0000-000000000000",
            "What is my order status?"
        );

        expect(result).toBeNull();
    });

    afterAll(async () => {
        await pool.end();
    });
});
