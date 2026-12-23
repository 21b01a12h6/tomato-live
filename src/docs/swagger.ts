
import swaggerUi from "swagger-ui-express";
import { Express } from "express";

const swaggerDocument = {
    openapi: "3.0.0",
    info: {
        title: "Tomato Live API",
        version: "1.0.0",
        description:
            "Order management, rider dispatch, live tracking, ETA, payments and AI support API."
    },
    servers: [
        {
            url: "https://tomato-live-d1xy.onrender.com",
            description: "Production server (Render)"
        },
        {
            url: "http://localhost:5000",
            description: "Local development server"
        }
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT"
            }
        }
    },
    security: [
        {
            bearerAuth: []
        }
    ],
    paths: {
        "/health": {
            get: {
                tags: ["Health"],
                summary: "Check API health",
                security: [],
                responses: {
                    "200": {
                        description: "API and dependencies are healthy"
                    },
                    "503": {
                        description: "A required service is unavailable"
                    }
                }
            }
        },
        "/api/auth/register": {
            post: {
                tags: ["Authentication"],
                summary: "Register a user",
                security: [],
                responses: {
                    "201": {
                        description: "User registered successfully"
                    }
                }
            }
        },
        "/api/auth/login": {
            post: {
                tags: ["Authentication"],
                summary: "Login and receive JWT token",
                security: [],
                responses: {
                    "200": {
                        description: "Login successful"
                    }
                }
            }
        },
        "/api/orders": {
            post: {
                tags: ["Orders"],
                summary: "Create an order",
                responses: {
                    "201": {
                        description: "Order created successfully"
                    }
                }
            }
        },
        "/api/orders/{orderId}": {
            get: {
                tags: ["Orders"],
                summary: "Get order details",
                parameters: [
                    {
                        name: "orderId",
                        in: "path",
                        required: true,
                        schema: {
                            type: "string",
                            format: "uuid"
                        }
                    }
                ],
                responses: {
                    "200": {
                        description: "Order details"
                    }
                }
            }
        },
        "/api/orders/{orderId}/track": {
            get: {
                tags: ["Tracking"],
                summary: "Get live tracking information",
                responses: {
                    "200": {
                        description: "Tracking information"
                    }
                }
            }
        },
        "/api/riders/{id}/location": {
            post: {
                tags: ["Riders"],
                summary: "Update rider GPS location",
                responses: {
                    "200": {
                        description: "Location updated successfully"
                    }
                }
            }
        },
        "/api/riders/{id}/offers": {
            get: {
                tags: ["Riders"],
                summary: "Get pending rider offers",
                responses: {
                    "200": {
                        description: "Rider offers retrieved"
                    }
                }
            }
        },
        "/api/riders/{id}/offers/{offerId}/accept": {
            post: {
                tags: ["Riders"],
                summary: "Accept a dispatch offer",
                responses: {
                    "200": {
                        description: "Offer accepted successfully"
                    }
                }
            }
        },
        "/api/payments/webhook": {
            post: {
                tags: ["Payments"],
                summary: "Process payment success webhook",
                security: [],
                parameters: [
                    {
                        name: "X-Signature",
                        in: "header",
                        required: true,
                        schema: {
                            type: "string"
                        },
                        description: "Timestamp and HMAC signature"
                    }
                ],
                responses: {
                    "200": {
                        description: "Payment event processed"
                    },
                    "401": {
                        description: "Invalid or expired signature"
                    }
                }
            }
        },
        "/api/eval/actors": {
            post: {
                tags: ["Evaluation"],
                summary: "Create evaluation actors",
                security: [],
                responses: {
                    "201": {
                        description: "Evaluation actors created"
                    },
                    "404": {
                        description: "Evaluation endpoint disabled"
                    }
                }
            }
        }
    }
};

export function setupSwagger(app: Express): void {
    app.use(
        "/docs",
        swaggerUi.serve,
        swaggerUi.setup(swaggerDocument)
    );
}
