\# Tomato Live — System Architecture



\## 1. Overview



Tomato Live is a backend system for food-order processing, restaurant decisions, rider dispatch, live delivery tracking, ETA calculation and payment verification.



The application uses a layered architecture with background workers and real-time communication.



\## 2. Technology Components



| Component | Responsibility |

|---|---|

| Node.js | JavaScript runtime |

| TypeScript | Application implementation |

| Express.js | HTTP API server |

| PostgreSQL | Persistent relational data |

| PostGIS | Geographic location and distance calculations |

| Redis | Queue and supporting in-memory data |

| BullMQ | Background dispatch jobs |

| Socket.IO | Real-time order and rider updates |

| JWT | Authentication |

| Zod | Request validation |

| Swagger | API documentation |



\## 3. High-Level Architecture



```mermaid

flowchart TD

&#x20;   C\[Customer] --> API\[Express API]

&#x20;   R\[Restaurant] --> API

&#x20;   D\[Rider] --> API

&#x20;   A\[Admin] --> API



&#x20;   API --> AUTH\[Authentication and Authorization]

&#x20;   AUTH --> CTRL\[Controllers]

&#x20;   CTRL --> SVC\[Business Services]



&#x20;   SVC --> DB\[(PostgreSQL and PostGIS)]

&#x20;   SVC --> REDIS\[(Redis)]

&#x20;   SVC --> Q\[BullMQ Dispatch Queue]



&#x20;   Q --> DW\[Dispatch Worker]

&#x20;   DW --> DB



&#x20;   SW\[Stale Rider Worker] --> DB



&#x20;   SVC --> SOCKET\[Socket.IO Server]

&#x20;   SOCKET --> C

&#x20;   SOCKET --> D

</code>

```



\## 4. Main Application Layers



\### Routes



Routes define API endpoints and apply the appropriate authentication and authorization middleware.



Main route groups include:



\- Authentication

\- Orders

\- Restaurants

\- Riders

\- Dispatch

\- ETA

\- Payments

\- AI Support

\- Evaluation



\### Controllers



Controllers process incoming HTTP requests, validate inputs and call the appropriate services.



\### Services



Services contain business logic for:



\- User authentication

\- Order creation and management

\- Restaurant decisions

\- Rider dispatch

\- ETA calculation

\- Payment webhook verification

\- AI-powered order support



\### Background Workers



The dispatch worker processes queued dispatch jobs, manages rider offers and handles retry processing.



The stale-rider worker processes rider availability based on location freshness.



\### Real-Time Communication



Socket.IO provides authenticated connections for order tracking and live rider location and ETA updates.



\## 5. Order and Dispatch Workflow



1\. A customer registers and logs in.

2\. The customer creates an order using the order API.

3\. The order is stored in PostgreSQL.

4\. The restaurant accepts or rejects the order.

5\. After restaurant acceptance and preparation, dispatch processing identifies an eligible nearby rider.

6\. A dispatch offer is created for the rider.

7\. The rider responds to the offer.

8\. The order is assigned when the offer is accepted.

9\. Rider location updates are processed and shared through Socket.IO.

10\. ETA information is calculated using geographic distance and configured travel assumptions.

11\. Order status is updated through the delivery lifecycle.



\## 6. Dispatch Reliability



The dispatch workflow uses:



\- Redis and BullMQ for background processing.

\- PostGIS for geographical distance calculations.

\- Offer expiration handling.

\- Retry scheduling when riders are unavailable.

\- A maximum dispatch retry limit.

\- Database transaction and concurrency handling.



\## 7. Database



PostgreSQL stores application data, including:



\- Users

\- Menu items

\- Orders

\- Order items

\- Restaurant profiles

\- Rider profiles

\- Dispatch offers

\- Payments

\- Payment webhook events



PostGIS supports geographical location storage and distance calculations.



\## 8. Security



\- JWT-based authentication.

\- Role-based access control.

\- Request validation.

\- Payment webhook signature verification.

\- Environment-based configuration.

\- Secrets excluded from source control.



\## 9. Deployment



The backend is deployed on Render.



\- API: https://tomato-live-d1xy.onrender.com/

\- Health: https://tomato-live-d1xy.onrender.com/health

\- Swagger: https://tomato-live-d1xy.onrender.com/docs



The deployed application uses hosted PostgreSQL and Redis services.





