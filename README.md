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

---

## Project Structure

```text
src/
  app.ts                        # Express app setup, middleware, routes
  server.ts                     # HTTP server startup & graceful shutdown
  config/env.ts                 # Zod-validated environment configuration
  controllers/                  # Express request validation & service orchestration
  middleware/
    auth.ts                     # Bearer / x-api-key admin authentication
    errorHandler.ts             # Centralized error & Zod formatting
    rateLimiter.ts              # API & webhook rate limiters
    webhookSignature.ts         # X-Hub-Signature-256 raw-body verification
  routes/                       # Versioned Express routers (/api/v1/*, /webhook)
  services/
    metaGraphApi.ts             # Meta Graph API client, retries, pagination & error normalization
    redis.ts                    # ioredis client, dedup locks, TTL conversation state
    recipientPolicy.ts          # ALLOWED_TEST_NUMBERS enforcement
    webhookProcessor.ts         # Async incoming message & status processor
  types/
    whatsapp.ts                 # Core WhatsApp & webhook interfaces
    metaApi.ts                  # Extended Meta Graph API request/response interfaces
  utils/
    errors.ts                   # Typed AppError hierarchy
    logger.ts                   # Pino logger with secret redaction
    validation.ts               # Shared Zod & parameter helpers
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
- `META_API_TIMEOUT_MS`: Optional Graph API request timeout in milliseconds (default `15000`).
- `META_API_MAX_RETRIES`: Optional retry count for transient Graph API errors (default `2`, max `5`).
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

Use `https://whatsapp-testing-a43r.onrender.com/webhook` (or `https://<your-ngrok-domain>/webhook` for local tunnels) as the Callback URL in Meta Developer Dashboard.

### 5. Run typecheck and build

```bash
npm run typecheck
npm run build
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
     - **Callback URL:** `https://whatsapp-testing-a43r.onrender.com/webhook`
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
- `POST /api/v1/messages/send` — Send text, interactive, media, location, contacts, or reaction messages
- `POST /api/v1/messages/send-template` — Preview (`"previewOnly": true`) or send an approved template
- `POST /api/v1/messages/mark-read` — Mark an incoming message as read
- `POST /api/v1/messages/marketing` — Send marketing template messages (`marketing_messages`)

### Media
- `POST /api/v1/media/upload` — Upload media (`fileBase64`, `mimeType`) to Meta Cloud API
- `GET /api/v1/media/:mediaId` — Retrieve temporary media URL & metadata
- `GET /api/v1/media/:mediaId/download` — Download media binary via authenticated Meta media URL
- `DELETE /api/v1/media/:mediaId` — Delete uploaded media

### Templates
- `GET /api/v1/templates` (supports `?status=APPROVED`) — List templates with approval status
- `POST /api/v1/templates/sync` — Force-sync templates from Meta WABA
- `POST /api/v1/templates` — Create a message template
- `GET /api/v1/templates/:templateId` — Get template by ID
- `POST /api/v1/templates/:templateId` — Edit an existing template
- `DELETE /api/v1/templates?name=...` — Delete template by name / HSM ID

### Business Profile, Phone Numbers & WABA Management
- `GET/POST /api/v1/business-profile` & `/api/v1/business-profile/:profileId` — Manage WhatsApp Business Profile
- `GET/POST /api/v1/phone-numbers` & `/api/v1/phone-numbers/:phoneNumberId` — List, create, inspect, update phone numbers
- `POST /api/v1/phone-numbers/:phoneNumberId/register|deregister|request-code|verify-code` — Registration & OTP verification
- `GET/POST /api/v1/phone-numbers/:phoneNumberId/settings|encryption|commerce-settings|compliance-info|official-business-account` — Phone settings & compliance
- `POST /api/v1/phone-numbers/:phoneNumberId/conversational-automation` & `GET /api/v1/bots/:botId` — Conversational automation
- `GET /api/v1/phone-numbers/:phoneNumberId/message-history` & `GET /api/v1/message-history/:messageHistoryId/events` — Message history
- `GET/POST /api/v1/waba`, `GET /api/v1/waba/activities`, `GET/POST/DELETE /api/v1/waba/subscriptions`, `GET/POST/DELETE /api/v1/waba/users`, `GET /api/v1/users/:userId/assigned-wabas`
- `GET /api/v1/businesses/:businessId`, `/owned-wabas`, `/client-wabas`, `/extended-credits`, `GET /api/v1/apps/:appId/connected-client-businesses`

### QR Codes, Flows, Calling & Blocked Users
- `GET/POST /api/v1/qr-codes`, `GET/DELETE /api/v1/qr-codes/:codeId`
- `GET/POST /api/v1/flows`, `POST /api/v1/flows/migrate`, `GET/POST/DELETE /api/v1/flows/:flowId`, `GET/POST /api/v1/flows/:flowId/assets`, `POST /api/v1/flows/:flowId/publish|deprecate`
- `GET /api/v1/calls/permissions`, `POST /api/v1/calls`
- `GET/POST/DELETE /api/v1/block-users`

### Conversations (Temporary Redis State)
- `GET /api/v1/conversations` — List active temporary conversations
- `GET /api/v1/conversations/:phone` — Inspect conversation state & recent delivery statuses

### Webhooks
- `GET /webhook` — Meta verification handshake
- `POST /webhook` — Meta incoming messages & status events (`X-Hub-Signature-256` verified)
