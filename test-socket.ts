
import { io } from "socket.io-client";
import "dotenv/config";

const token = process.env.TEST_CUSTOMER_TOKEN;

if (!token) {
    throw new Error("TEST_CUSTOMER_TOKEN is missing");
}

const orderId = "b62d1a8d-2a5d-4d89-a3be-36b0c5803d6d";

console.log("Starting live order tracking test...");

const socket = io("http://localhost:5000", {
    auth: { token },
    transports: ["websocket"],
});

// Track whether an ETA update arrives.
let etaReceived = false;

// Customer successfully connects.
socket.on("connect", () => {
    console.log("Customer connected!");
    console.log("Joining order tracking room...");

    socket.emit("order:join", orderId, (response: any) => {
        console.log("Order room response:", response);

        if (!response.success) {
            console.log("Unable to join tracking room.");
            socket.disconnect();
            process.exit(1);
        }

        console.log("Waiting for live GPS and ETA updates...");
    });
});

// Receive live rider GPS location.
socket.on("rider:location", (data) => {
    console.log("LIVE RIDER LOCATION RECEIVED:");
    console.log(data);
});

// Receive live ETA updates.
socket.on("eta:update", (data) => {
    etaReceived = true;

    console.log("LIVE ETA UPDATE RECEIVED:");
    console.log(data);
});

// Receive order status updates.
socket.on("order:status", (data) => {
    console.log("ORDER STATUS UPDATE RECEIVED:");
    console.log(data);
});

// Connection authentication errors.
socket.on("connect_error", (error) => {
    console.log("Connection failed:", error.message);
    socket.disconnect();
    process.exit(1);
});

// Disconnect notification.
socket.on("disconnect", (reason) => {
    console.log("Customer disconnected:", reason);
});

// Stop test after 2 minutes.
setTimeout(() => {
    if (!etaReceived) {
        console.log("No ETA event received within 2 minutes.");
    } else {
        console.log("Live tracking test completed.");
    }

    socket.disconnect();
    process.exit(0);
}, 120000);
