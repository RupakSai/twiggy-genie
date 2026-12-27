# Architecture

Twiggy Genie is a Next.js App Router application running on the Node.js runtime. PostgreSQL stores the catalog and every user-specific record. Prisma handles schema migrations and database queries. Zod validates input at each public entry point.

| Component | Responsibility |
| --- | --- |
| `app/page.tsx` | Genie chat, catalog, cart, order history, account and checkout |
| `app/api/[...action]/route.ts` | Browser session, profile, conversations, personal MCP tokens, tools, chat SSE and evaluator tokens |
| `app/mcp/route.ts` | Bearer authentication and MCP Streamable HTTP |
| `lib/contracts.ts` | Shared input schemas and tool descriptions |
| `lib/auth.ts` | Password verification and purpose-scoped, expiring sessions |
| `lib/commerce.ts` | Catalog filters, cart, previews, placement and simulated orders |
| `lib/agent.ts` | Bounded Gemini and OpenAI tool orchestration and chat approval |
| `prisma/seed.ts` | Validate and import catalog records by supplied ID |

## Data and authentication

A restaurant has many dishes. A user owns sessions, saved addresses, vegetarian browsing mode, cart lines, confirmations, orders, conversations and personal MCP credentials. A cart line references a catalog dish. Orders retain a snapshot of items, prices, address and estimated delivery. A later catalog edit leaves order history intact.

Passwords use scrypt with a unique random salt. The app stores digests of randomly generated 256-bit tokens. Its browser session is a seven-day, HttpOnly, SameSite=Lax cookie with Secure enabled in production. Evaluator credentials expire after one hour. A newly created personal MCP credential is displayed once, expires after 30 days and stores only its digest. Replacement and revocation write to PostgreSQL. Last-use timestamps update at most once every five minutes. Browser cookies and both kinds of MCP credentials have separate purposes. Queries for orders, confirmations and cart lines are scoped to the authenticated user. The evaluator creates a fresh profile and one-hour MCP session for each request. The published JSON contract uses no secret header on an isolated deployment with `EVAL_TOKEN_MODE=assessment`. A separate legacy private mode can require a configured secret. Ordinary production with neither mode returns 403.

Authentication, token creation, chat and writes use PostgreSQL fixed-window counters. The hosting layer should supply trusted client addresses before per-IP limits are delegated to it. The app treats off-Vercel traffic as one shared source and uses a per-account or per-email limit where available. Browser writes and MCP requests check the Origin header when supplied. Provider keys and token digests stay on the server.

## Shared commerce and protocol

The browser calls `/api/tools/*`. Discover and expanded Genie share one transcript and one mounted composer. Supported browsers transition the content view while keeping the composer attached. Reduced motion uses an immediate view change. A resize observer reserves space for the composer and cart dock. Browser history records view transitions, and the discovery and menu scroll positions are restored separately. Food photos are local generated assets keyed by normalized dish family or actual cuisine, independent of commerce eligibility. The checkout button submits its confirmation ID to `/api/checkout` and opens tracking directly. MCP uses a stateless official SDK server and Web Standard Streamable HTTP transport. The SDK handles initialization, capability discovery and tool calls. MCP returns JSON for requests, with structured tool results and a text representation. Standalone GET streaming and session termination return HTTP 405 because the transport keeps no sessions. Genie invokes the same eight tool definitions and implementations in process, avoiding a loopback HTTP round trip.

Search resolves the delivery city from the profile and uses its coordinates or the dataset restaurant mean. Locale aliases normalize at the request boundary. Combined restaurant and dish search supports token prefixes, catalog spellings, sorting and a separate diagnostic for nearby kitchens, eligible menus and next opening time. A matching menu dish must satisfy the user's diet and allergen restrictions and any stricter order filters. Positive-price dishes with listed allergen data are filtered in application code with exact normalized labels. A declared allergy fails closed if a dish lacks allergen information. Jain requires the source Jain flag and a vegetarian dish. Menus and orders use the same filters. Description fields remain in the database and are omitted from tool output. Names are ordinary strings and are rendered as text in the browser. Model-visible results exclude addresses and confirmation IDs.

Restaurants must be enabled and within their supplied opening interval in India Standard Time. The closing endpoint is exclusive and overnight intervals wrap at midnight. Browsing can show closed restaurants and next opening times. Search, menu, cart creation, preview and placement enforce the same straight-line distance limit. The 15 km default is based on a measured maximum restaurant-to-city-mean distance of about 12.2 km. Discovery can distinguish a missing dish, a closed matching restaurant, no serviceable restaurants and a price or ETA conflict. ETA is prep time plus road time estimated from the Haversine distance, a 1.25 route multiplier, and 25 km/h average speed. Without coordinates, the app labels the fallback estimated from the city’s catalog centre. Browser geolocation and explicit OpenCage or private Nominatim lookups can supply coordinates. Replacing a saved address without confirming a new pin clears stale coordinates. Nearest sorting uses full-precision Haversine distance before rounding for display. The proxy requires configuration and receives only a submitted locality or coordinates, apart from the address set in the account. For multiple dishes the simulator uses the largest ETA and assumes parallel preparation and delivery.

Saved addresses are owned by the authenticated account. PostgreSQL enforces one default per account. Address mutations are serialized using the same user lock as checkout. An active address is copied into the existing user destination fields so every commerce tool still uses a shared address and serviceability model. Switching or editing the active delivery destination increments the cart revision. The next chat turn checks a location fingerprint and clears stale recommendations and search scope when the active location changes. It preserves existing cart items and historic order snapshots. Removing the active address selects the remaining default or first saved address. Location input in the legacy profile route uses the same saved-address transaction. The migration copies pre-existing addresses and keeps city-only evaluator profiles valid.


## Checkout and simulation

Cart mutations, previews and placement take a PostgreSQL row lock on the user. Profile changes increment the same cart revision. Strict limits survive subsequent cart edits. Budget is checked against the payable total in paise. Explicit spice levels apply to catalog suggestions and cart validation. A profile budget is advisory. Reviews show the entire itemized total. Multi-restaurant carts are simulated together and have no extra fees.

Preview issues a random, opaque confirmation ID and stores only its digest with a five-minute expiry, owner, cart revision and snapshot. Placement checks the owner, revision, expiry, used flag and current eligibility. It recomputes the snapshot and compares it structurally. The same transaction writes the order, consumes the confirmation, clears the cart and advances its revision. A concurrent or repeated request receives a stale or consumed error and can recover the order through tracking. Above ₹2,000, an additional acknowledgement is required.

The personal MCP preview returns the linked account and a Twiggy checkout link. The preview ID travels in the link fragment. The browser submits it to the review route using its own session, and the server checks ownership, expiry and revision before returning the saved snapshot. The signed-in user approves it through the existing checkout transaction. Personal bearer tokens cannot place an order directly. The isolated evaluator protocol retains direct placement. Tracking links require the matching Twiggy browser session and open a durable PostgreSQL order.

Vegetarian mode is independent of the health/safety profile. Dish mode only permits vegetarian dishes. Restaurant mode additionally requires all 25 catalog dishes to be vegetarian, without assumptions about other menu items, facilities or cross-contact. Cart review shows conflicts after a mode or location change and preserves the items. Account users must set a delivery address before preview or placing. Evaluation profiles are exempt so automated tests can use the city centroid.

Genie exposes preview to the browser. An explicit place-order message or checkout button submits the shown confirmation ID. Only the direct browser approval path can invoke placement on behalf of Genie. The model can neither see the confirmation ID nor invoke placement. Cancellation in chat also requires a direct user command. External clients receive the preview ID and are responsible for presenting the order and collecting explicit approval before invoking placement. The ID authenticates the order snapshot and does not establish human consent.

Orders progress from placed to accepted after 10 seconds, preparing after 30 seconds, out for delivery at 65% of the simulated ETA with a 45-second minimum, and delivered at the ETA with a 75-second minimum. Status comes from PostgreSQL timestamps and the recorded ETA. An explicit cancellation is stored transactionally and is available before preparation begins. The mobile and desktop interface poll an active order periodically. The simulator uses no worker or always-running timer.

## Agent and streaming

The provider receives a small recent-turn window, bounded prior tool references, profile restrictions and a shared set of tool declarations. The agent streams text, tool activity and usage in server-sent events. Only the browser gets the full preview result. A database lease permits one active chat per user. The agent limits model rounds, tool calls, output tokens, time, and account and global model usage. Common discovery, confirmation, and cart follow-ups run locally through the same tools. An affirmative search follow-up cannot place an order. A broad follow-up clears the previous dish and temporary pure-vegetarian restaurant scope. An explicit mixed-menu request also clears that scope. Budget and delivery-time limits stay in force until the user replaces or removes them. Saved menu mode, dietary preferences and allergens are enforced in commerce. The model cannot independently enable pure-vegetarian restaurant scope. A named substitution preserves quantity through one atomic cart operation. Constraints applied during item additions stay with the cart. A preview also records its explicit constraints with the confirmation snapshot. Browse uses the account’s safety profile and browsing mode instead of inheriting a conversation search. Provider errors surface in the chat while browsing and direct review remain available. Activity uses actual tool start and result events and exposes only allowlisted argument values in its technical view. Physical serviceability and opening counts are calculated before vegetarian menu scope. Structured search diagnostics identify missing catalog matches, closures, dietary and allergen conflicts, and budget or ETA limits.

Each conversation stores scoped search context and ordered user and assistant messages. The migration imports legacy transcripts. A request ID reserves the message pair before tools run. Duplicate delivery can fetch the recorded reply without executing its tools again. Interrupted turns retain their status and direct the customer to the current cart or orders when needed. History reads use ownership checks and pagination. Stored tool details omit checkout credentials, addresses, cart snapshots and system prompts. Opening an old conversation performs reads only.

A conversational restriction extracted from a clear user statement is persisted in its conversation and applied inside commerce. The user's explicit profile remains authoritative. `New chat` starts a separate conversation. A cart with existing lines can still have its own stricter checkout limits. Emptying the cart clears cart-specific constraints.

## Deployment

Use an isolated PostgreSQL database for assessment, a pooled application connection and a direct migration connection suitable for DDL. Deploy with Node.js 24. Prisma is constructed once per warm function instance and reuses connections. Tune pool size for aggregate concurrency and run migrations outside the Vercel build. PostgreSQL backs rate windows, session digests, cart locks, confirmation state and conversation leases. The chat route allows 60 seconds and bounds provider work to 52 seconds. The Node.js MCP handler starts a stateless Streamable HTTP transport per request. The production runtime follows real India time. The deterministic clock override applies only to local development and tests. Configure the canonical public HTTPS `APP_ORIGIN` so the UI can offer the deployed MCP URL. OAuth account linking needs a maintained authorization server tied to Twiggy account identity, protected-resource and issuer discovery, authorization code with PKCE, validated redirects, audience and scopes, token expiration, revocation, and refresh if supported. Client registration or a supported client identity mechanism must be verified against the intended client over public HTTPS. The proprietary account cookie alone cannot provide this. The current release uses personal bearer credentials. See the [deployment sequence](README.md#deployment) for public origin, database, evaluation and credential settings. [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)

## Food memory, group meals and live chat tracking

```mermaid
flowchart LR
    Web[Web and voice input] --> Chat[Genie chat]
    Web --> Commerce[Shared commerce]
    Chat --> Commerce
    SDK[Authenticated MCP client] --> Commerce
    Chat --> Gemini[Gemini streaming]
    Chat --> Memory[Account food memory]
    Chat --> Weather[Optional city weather]
    Commerce --> PG[(PostgreSQL)]
    Memory --> PG
    Card[Chat tracking card] -->|Authenticated status events| Commerce
```

Food memory derives ratings from completed order snapshots. Recent orders count twice toward frequent dish, restaurant and cuisine labels. Repeated full item/quantity combinations determine the usual meal. Spend is shown as the middle half of observed totals. Disabling memory turns off personalization. Clearing applies an account cutoff without rewriting past orders. All current recommendation and reorder candidates go through shared catalogue or cart validation.

Group planning uses supported counts, per-person and total caps, shared allergy rules and diet-specific searches. Adding a whole meal locks the user, validates the shared cart and commits all lines or none. It requires an empty cart to avoid overwriting existing selections. Checkout still issues its own fresh confirmation. Items and prices remain authoritative in PostgreSQL.

Chat messages persist the order identifier in execution metadata. Visible cards subscribe to authenticated order events, reconnect after bounded streams or loss of connectivity, and stop at terminal states. The Orders page refreshes active status independently. PostgreSQL stores order placement, ETA and cancellation timestamps. Both tracking interfaces and MCP derive lifecycle stages from those fields.

Speech recognition and optional speech synthesis run through the browser. Voice input writes editable text to the existing composer. A recognized string never submits automatically. Tool-enabled Gemini turns buffer tentative tool-driving prose. Safe text-only responses can forward incremental provider chunks directly.

The optional weather adapter fetches current conditions using rounded city-centre coordinates. It validates the response and caches data for 15 minutes, with an explicit fallback when there is no current observation. Enable the free provider only for an eligible non-commercial deployment. [Open-Meteo terms](https://open-meteo.com/en/terms)

## Account order history and reorder

Genie routes historical order requests through an account-scoped query with status filters. The conversation keeps a small list of order references so customers can refer to an earlier item by position. History cards show saved prices, quantities and status. The Orders page can fetch older records. The public MCP tool set remains the eight assessment tools.

Reordering resolves an existing order reference, checks current restaurant hours, and revalidates the entire meal through shared commerce. A closed restaurant results in a named reopening message in India time where available. An open restaurant can produce a new review. A successful reorder preview still requires explicit approval to place.

The composer displays native recognition inline and updates the editable draft. The browser flushes genuine streamed text on animation frames. Assistant message actions share a compact footer with actual execution details.
