# WhatsApp Cloud API Testing Platform

A standalone Node.js + TypeScript + Express.js backend for testing real-world Meta WhatsApp Business Platform Cloud API messaging, webhooks, interactive messages, approved templates, delivery status tracking, and temporary Redis conversation state.

---

## Tech Stack

- **Runtime & Language:** Node.js, TypeScript (strict mode)
- **Web Framework:** Express.js
- **Meta Integration:** Official Meta Graph API (`axios`)
- **State & Deduplication:** Redis (`ioredis`) — temporary state only with TTLs
- **Validation & Logging:** Zod, Pino (`pino`, `pino-http`)
- **Security:** `X-Hub-Signature-256` HMAC verification, `ADMIN_API_KEY` auth, Helmet, CORS, rate limiting
- **Testing:** Vitest + Supertest

---

## Project Structure

```text
src/
  app.ts                        # Express app setup, middleware, routes
  server.ts                     # HTTP server startup & graceful shutdown
  config/env.ts                 # Zod-validated environment configuration
  middleware/
    auth.ts                     # Bearer / x-api-key admin authentication
    errorHandler.ts             # Centralized error & Zod formatting
    rateLimiter.ts              # API & webhook rate limiters
    webhookSignature.ts         # X-Hub-Signature-256 raw-body verification
  routes/
    healthRoutes.ts             # /api/v1/health, /redis, /meta
    messageRoutes.ts            # /api/v1/messages/send, /send-template
    templateRoutes.ts           # /api/v1/templates, /sync
    conversationRoutes.ts       # /api/v1/conversations, /:phone
    webhookRoutes.ts            # /webhooks/meta/whatsapp (GET & POST)
  services/
    metaGraphApi.ts             # Meta Graph API client & rate-limit/error handling
    redis.ts                    # ioredis client, dedup locks, TTL conversation state
    recipientPolicy.ts          # ALLOWED_TEST_NUMBERS enforcement
    webhookProcessor.ts         # Async incoming message & status processor
  types/whatsapp.ts             # TypeScript interfaces for Graph API & webhooks
  utils/
    errors.ts                   # Typed AppError hierarchy
    logger.ts                   # Pino logger with secret redaction
tests/                          # Vitest + Supertest unit & integration tests
```

---

## Local Development Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in the variables:

- `ADMIN_API_KEY`: Generate a strong secret (`openssl rand -hex 32`).
- `META_ACCESS_TOKEN`: Permanent System User token (or temporary token) from Meta.
- `META_APP_SECRET`: App Secret from Meta App Dashboard -> App Settings -> Basic.
- `META_VERIFY_TOKEN`: Any random string you choose (must match Meta Webhook config).
- `META_APP_ID`: Your Meta App ID.
- `META_WABA_ID`: Your WhatsApp Business Account ID.
- `META_PHONE_NUMBER_ID`: Your registered company WhatsApp Phone Number ID.
- `META_GRAPH_API_VERSION`: e.g., `v22.0`.
- `REDIS_URL`: Local Redis (`redis://localhost:6379`) or Render external Redis URL (`rediss://...`).
- `ALLOWED_TEST_NUMBERS`: Comma-separated list of permitted test recipient numbers (e.g., `919876543210`).

### 3. Run in development mode

```bash
npm run dev
```

### 4. Expose local server for Meta Webhooks (optional for local testing)

```bash
ngrok http 8080
```

Use `https://<your-ngrok-domain>/webhooks/meta/whatsapp` as the Callback URL in Meta Developer Dashboard.

### 5. Run typecheck, build, and tests

```bash
npm run typecheck
npm run build
npm test
```

---

## Meta Developer Dashboard Setup Instructions

1. **Create / Open Meta App:**
   - Go to [Meta for Developers](https://developers.facebook.com/) -> **My Apps**.
   - Select your Business App (with the **WhatsApp** product added).
2. **Get Credentials:**
   - **App ID & App Secret:** **App Settings -> Basic** -> copy `App ID` (`META_APP_ID`) and `App Secret` (`META_APP_SECRET`).
   - **Phone Number ID & WABA ID:** **WhatsApp -> API Setup** -> copy `Phone number ID` (`META_PHONE_NUMBER_ID`) and `WhatsApp Business Account ID` (`META_WABA_ID`).
   - **Access Token:** Generate a **System User** permanent token in **Meta Business Suite -> Business Settings -> System Users** with `whatsapp_business_messaging` and `whatsapp_business_management` permissions (`META_ACCESS_TOKEN`).
3. **Configure Webhooks:**
   - Go to **WhatsApp -> Configuration -> Webhook**.
   - Click **Edit**:
     - **Callback URL:** `https://<your-render-or-ngrok-host>/webhooks/meta/whatsapp`
     - **Verify token:** Exact value of `META_VERIFY_TOKEN` in your `.env` / Render env vars.
   - Click **Verify and save**.
   - Under **Webhook fields**, click **Manage** and subscribe to **`messages`** (this delivers both incoming messages and message delivery/read/failed statuses).
4. **Add Test / Personal Phone Number:**
   - If your app is in **Development** mode, add your personal WhatsApp number under **WhatsApp -> API Setup -> To -> Manage phone number list** and verify via OTP.
   - Add your personal number to `ALLOWED_TEST_NUMBERS` in `.env` / Render.
5. **Templates:**
   - Create and submit templates in **Meta WhatsApp Manager -> Account Tools -> Message Templates**.
   - Once `APPROVED`, call `POST /api/v1/templates/sync` to fetch them.

---

## Render Deployment

1. Push this repository to GitHub (ensure `.env` is never committed).
2. In [Render](https://render.com/), choose **New -> Blueprint** and select this repository (uses `render.yaml`), OR create:
   - A **Redis** instance on Render.
   - A **Web Service** (Node runtime or Docker using `Dockerfile`).
3. Set `REDIS_URL` to your Render Redis connection string (`redis://...` internal or `rediss://...` external).
4. Add all `META_*`, `ADMIN_API_KEY`, and `ALLOWED_TEST_NUMBERS` environment variables in Render.
5. Verify deployment:
   - `GET https://<your-app>.onrender.com/api/v1/health`
   - `GET https://<your-app>.onrender.com/api/v1/health/redis`
   - `GET https://<your-app>.onrender.com/api/v1/health/meta`

---

## API Reference

All `/api/v1/messages/*`, `/api/v1/templates/*`, and `/api/v1/conversations/*` endpoints require `Authorization: Bearer <ADMIN_API_KEY>` (or `x-api-key: <ADMIN_API_KEY>`).

### Health
- `GET /api/v1/health` — Server status
- `GET /api/v1/health/redis` — Redis connectivity & latency
- `GET /api/v1/health/meta` — Meta Graph API & phone number status

### Messaging
- `POST /api/v1/messages/send` — Send text or interactive (button/list) message
  ```bash
  curl -X POST http://localhost:8080/api/v1/messages/send \
    -H "Authorization: Bearer $ADMIN_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{"to":"919876543210","type":"text","text":"Hello from company WhatsApp!"}'
  ```
- `POST /api/v1/messages/send-template` — Preview (`"previewOnly": true`) or send an approved template
  ```bash
  curl -X POST http://localhost:8080/api/v1/messages/send-template \
    -H "Authorization: Bearer $ADMIN_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{"to":"919876543210","templateName":"hello_world","languageCode":"en_US","previewOnly":false}'
  ```

### Templates
- `GET /api/v1/templates` (supports `?status=APPROVED`) — List templates with approval status
- `POST /api/v1/templates/sync` — Force-sync templates from Meta WABA

### Conversations (Temporary Redis State)
- `GET /api/v1/conversations` — List active temporary conversations
- `GET /api/v1/conversations/:phone` — Inspect conversation state & recent delivery statuses

### Webhooks
- `GET /webhooks/meta/whatsapp` — Meta verification handshake
- `POST /webhooks/meta/whatsapp` — Meta incoming messages & status events (`X-Hub-Signature-256` verified)
