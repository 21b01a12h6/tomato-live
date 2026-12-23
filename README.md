\# Tomato Live



\## Overview



Tomato Live is a real-time food-order dispatch and tracking backend. It manages customer orders, restaurant decisions, rider assignment, live GPS updates, delivery ETA, payment webhook verification and AI-powered order support.



\## Technology Stack



\- Node.js and TypeScript

\- Express.js

\- PostgreSQL with PostGIS

\- Redis and BullMQ

\- Socket.IO

\- JWT authentication and role-based access control

\- Zod validation

\- Swagger API documentation

\- Jest and Supertest



\## Architecture



The application uses a layered backend structure:



\- \*\*Routes:\*\* API endpoint definitions and middleware.

\- \*\*Controllers:\*\* HTTP request handling and validation.

\- \*\*Services:\*\* Business logic for orders, dispatch, ETA, payments and support.

\- \*\*Workers:\*\* Background dispatch and stale-rider processing.

\- \*\*Config:\*\* Database, Redis, queue and Socket.IO configuration.



See \[ARCHITECTURE.md](./ARCHITECTURE.md) for details.



\## Features



\- Customer registration and login.

\- JWT authentication and role-based authorization.

\- Order creation with idempotency keys.

\- Restaurant order acceptance, rejection and preparation updates.

\- Rider availability and GPS location updates.

\- Nearest-rider dispatch and offer response.

\- Dispatch retry and expiration handling.

\- Real-time order tracking using Socket.IO.

\- ETA calculation using geographical distance.

\- Payment webhook signature verification.

\- AI-powered order support.

\- Swagger API documentation.

\- Health endpoint for service dependency checks.



\## API Endpoints



| Method | Endpoint | Purpose |

|---|---|---|

| POST | `/api/auth/register` | Register user |

| POST | `/api/auth/login` | Login |

| GET | `/api/auth/me` | Get authenticated user |

| POST | `/api/orders` | Create order |

| GET | `/api/orders/:orderId` | Retrieve order |

| GET | `/api/orders/:orderId/track` | Track order |

| GET | `/api/orders/:orderId/eta` | Order ETA |

| POST | `/api/orders/:orderId/status` | Update order status |

| PATCH | `/api/orders/:orderId/decision` | Restaurant decision |

| GET | `/api/restaurants/orders` | Restaurant orders |

| PATCH | `/api/restaurants/orders/:orderId/decision` | Accept or reject |

| PATCH | `/api/restaurants/orders/:orderId/status` | Preparation status |

| PATCH | `/api/riders/availability` | Rider availability |

| PATCH | `/api/riders/location` | Rider location |

| GET | `/api/riders/offers` | Rider offers |

| PATCH | `/api/riders/offers/:offerId/respond` | Respond to offer |

| POST | `/api/riders/:id/location` | Challenge-compatible GPS update |

| GET | `/api/riders/:id/offers` | Challenge-compatible offers |

| POST | `/api/riders/:id/offers/:offerId/accept` | Accept offer |

| POST | `/api/dispatch/:orderId` | Admin dispatch |

| GET | `/api/eta/:orderId` | Calculate ETA |

| POST | `/api/payments/webhook` | Payment webhook |

| GET | `/api/support/:orderId` | Order support information |

| POST | `/api/support/:orderId/ask` | Ask order question |

| POST | `/api/eval/actors` | Evaluation actors |



Authenticated endpoints require a valid JWT Bearer token, except public registration, login and the payment webhook. Evaluation actor access is controlled by application configuration.



\## Local Setup



\### Prerequisites



\- Node.js

\- PostgreSQL with PostGIS

\- Redis



\### Installation



```bash

git clone https://github.com/21b01a12h6/tomato-live.git

cd tomato-live

npm install

```



\### Environment Configuration



Create a `.env` file in the project root. Refer to `.env.example` for the required environment variable names and example values.



Never commit real credentials, passwords, tokens or secrets.



\### Run Locally



```bash

npm run dev

```



\### Build



```bash

npm run build

```



\### Start Production Build



```bash

npm run start

```



\### Run Tests



```bash

npm test

```



\## Live Deployment



\- \*\*API Base URL:\*\* https://tomato-live-d1xy.onrender.com/

\- \*\*Health Check:\*\* https://tomato-live-d1xy.onrender.com/health

\- \*\*Swagger Documentation:\*\* https://tomato-live-d1xy.onrender.com/docs



The health endpoint reports API, database and Redis connectivity.



The service is deployed on Render. Availability may be affected by free-tier sleep and platform limitations.



\## AI Usage Log



AI assistance was used during development for:



\- Understanding backend architecture and implementation approaches.

\- Debugging TypeScript, PostgreSQL, Redis and API issues.

\- Reviewing dispatch and retry logic.

\- Improving API documentation and test workflows.

\- Reviewing error handling and security considerations.



Implementation, integration, testing and deployment were carried out as part of the project development process.



\## Security



\- Secrets and environment files are excluded from version control.

\- Authentication uses JWT.

\- Role-based authorization protects restricted operations.

\- Request validation is applied to API inputs.

\- Payment webhook requests use signature verification.



\## Project Repository



https://github.com/21b01a12h6/tomato-live



