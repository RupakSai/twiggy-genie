# Twiggy Genie

Twiggy Genie is a simulated food-ordering app for the India AI Open assessment. It supports conversational ordering with Gemini, manual browsing, and eight tools over MCP. All three entry points share one PostgreSQL commerce backend. Payments and deliveries are simulated.

## Run locally

Use Node.js 22.13+ on the Node 22 line, or Node 24+, npm, and PostgreSQL. Run these commands from the project directory.

```sh
npm ci
createdb twiggy
cp -n .env.example .env
# Set DATABASE_URL and GEMINI_API_KEY in .env.
npm run db:migrate
npm run db:seed
npm run dev -- --hostname 127.0.0.1
```

Open [Twiggy Genie](http://127.0.0.1:3000). Register, use the delivery profile to set dietary preferences and allergies, then browse or ask Genie for a meal. The delivery picker supports device location and manual address entry.

The dataset ZIP and its extracted files match byte for byte. The CSV and JSON catalog rows also match after normalizing CSV types. Seeding uses JSON because it preserves booleans, numbers, and allergen lists directly. The seed upserts all 120 restaurants and 3,000 dishes by their original IDs. Intents are read directly from `twiggy_genie_v1/intents.json`.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `GEMINI_API_KEY` | Primary server-side model credential |
| `GEMINI_MODEL` | Defaults to `gemini-3.5-flash-lite` |
| `GENIE_PROVIDER` | `gemini` by default, optional `openai` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional OpenAI credentials and model, default `gpt-4o-mini` |
| `EVAL_TOKEN_MODE` | Set to `assessment` on the isolated review deployment to enable the official header-free evaluator request. Leave unset on the customer deployment. |
| `EVAL_TOKEN_SECRET` | Optional for a separate private evaluator. Use at least 24 characters in production. Assessment mode takes precedence. |
| `APP_ORIGIN` | Canonical public HTTPS origin for external assistants and proxy deployments |
| `DELIVERY_RADIUS_KM` | Straight-line catalogue service radius, default 15 km |
| `OPENCAGE_API_KEY` | Optional server-only key for live address lookup |
| `GEOCODER_URL`, `GEOCODER_CONTACT` | Optional private Nominatim-compatible service and contact identifier |
| `TWIGGY_WEATHER` | Optional `open-meteo` for a qualifying non-commercial simulation. Leave blank to use customer-supplied weather context. |
| `TWIGGY_SIMULATION_TIME` | Optional local/test India clock override, e.g. `20:00` |

## Discovery and delivery

Discover opens first. Photo-led cuisine shortcuts filter the catalog, and restaurants delivering now appear separately from those opening later. Search supports cuisine, diet, price, rating, ETA and sorting. Menu variants are grouped only where their diet, allergens and spice level agree, with each variant retaining its own price and ID. The floating Genie composer opens the shared conversation and remains available while browsing. Minimizing it or using browser Back preserves discovery filters, scroll position, the transcript and the cart. Expand Genie activity to see actual tool names, statuses and timings. Genie handles catalogue searches and cart changes through the same tools as external MCP clients. A plain `yes` never places an order. Use the checkout button or say `place the order` after reviewing a current preview.

Open the location control to add, edit, select or remove saved addresses. Choose Home, Work, Other or a custom label. The first address is the default. You can set a different default without changing the current delivery address. Selecting an address updates Discover, Genie and checkout. The cart remains available and is checked against the new location. Review the order again after a delivery address change. Existing saved addresses are copied by the migration. City-only assessment profiles still work.

Choose **Use my current location** to request browser coordinates. The picker uses the reported accuracy to reject coarse device fixes. Check the suggested address or enter the building and street yourself. Search for a manually entered address if a lookup provider is configured, then select a matching result and confirm its pin. Area matches may need a corrected pin. You can also enter a map pin. Editing address details clears an old pin on save unless you explicitly confirm that it still belongs to the address. Without a pin, Twiggy labels the city-centre fallback.

Set the server-only `OPENCAGE_API_KEY` in `.env` and restart Twiggy to enable live forward and reverse lookup. A private Nominatim-compatible service can be configured with `GEOCODER_URL` and `GEOCODER_CONTACT`. OpenCage requests set `no_record=1`. The public OpenStreetMap Nominatim endpoint is excluded. Live OpenCage lookup was verified with public landmarks in all six supported cities. The device test supplied a known browser position. [OpenCage API](https://opencagedata.com/api) · [Nominatim service policy](https://operations.osmfoundation.org/policies/nominatim/)

The default service radius is 15 km straight-line distance. Set `DELIVERY_RADIUS_KM` to change it. Without a saved pin, distances use the mean coordinates of the dataset restaurants in the selected city. ETA estimates time from Haversine distance, a 1.25 route multiplier, a 25 km/h average speed, and the dish preparation time. The estimate uses no live routing or traffic feed.

Vegetarian mode persists per account. **Vegetarian dishes** allows only vegetarian dishes, including those from mixed menus. **Pure vegetarian menus** requires all 25 supplied dishes at a restaurant to be vegetarian. No restaurant meets that criterion in the dataset. Twiggy displays an empty state rather than inferring how a kitchen operates. A mixed cart remains visible and blocks checkout until the conflicting items are removed or the mode changes. Turning off the mode leaves the account's dietary and allergy preferences in force.

### Hyderabad discovery reproduction

At 00:27 IST, four Hyderabad restaurants were open. The real MCP client found dosa at Tiffin Hub 10, no pizza in the catalog, and zero open dishes below ₹200. Two enabled restaurants had sub-₹200 dishes but opened at 10:00 IST. Genie distinguishes closed menus from location, diet, budget and ETA limits. If a temporary pure-vegetarian request excludes all menus, ask for any dosa or choose the mixed-menu action. A saved pure-vegetarian mode must be changed explicitly. Independent browsing uses the saved profile and browsing mode.

The navigation mark is original SVG from `app/icon.svg`. The catalog has no supplied photographs. Twiggy uses 62 local food thumbnails, including 24 licensed Wikimedia Commons photographs. Every supplied dish maps to a representative food family. Portion variants and some restaurants share relevant photos. See [Food image sources](public/food/SOURCES.md) for attribution and the mapping approach. The supplied dataset and README contain no redistribution license. The organizer permits private database hosting for the assessment. The source repository excludes the dataset, ZIP and raw evaluation artifacts.

The vegetarian-mode error came from a still-running development server using the previous generated Prisma model. The database migration had already added the field. Starting the app now regenerates Prisma before Next.js loads, and existing accounts retain their stored preference. Restart the dev process after schema changes.

## Genie conversation history

Open **Conversation history** in Genie to start, search, rename, resume or delete a conversation. On mobile it opens as a drawer. PostgreSQL keeps the history across devices and sign-ins. Existing transcripts are imported by the conversation migration. The floating composer continues the active chat. New chat starts fresh and keeps the shared cart. Historical recommendations retain their original context. Ask Genie to check live prices and availability before ordering from an older recommendation.

## Genie release features

- **Food personalization** uses delivered orders to rank frequent dishes, cuisines and restaurants. It includes typical spend, spice and recent meals. Open Account preferences to view, disable or clear it. Clearing starts a new learning window and keeps your order history. A direct request to reorder a previous meal can still look up historical orders. It validates current eligibility and requires an empty cart and a fresh preview.
- **Chat tracking** updates automatically every five seconds while an active order card is visible. Status comes from the same PostgreSQL-backed simulator used by website orders and MCP. Use “Where is my order?” to attach an account order placed through either channel. Older chats created before tracking references were stored may need this command once.
- **Voice** uses the browser’s Speech Recognition feature where available, with English (India) and Hindi choices in Account preferences. Tap the microphone once to listen and again to stop. After recognition, edit the draft and send it manually. Use the speaker button to hear an assistant message. Browser recognition may use an external browser service. It can be unavailable in some profiles, devices or networks.
- **Hinglish** uses Gemini with shared commerce guardrails and common local ordering phrases. “Haan” alone cannot approve a checkout. Use the review button or an explicit confirmation.
- **Group meals** accept diner counts, shared or per-person budgets and mixed preferences. Use “add the group meal” after reviewing a plan. All stated allergies apply across the group. The simulated shared cart can contain items from multiple restaurants. Menu declarations give no guarantee about cross-contact.
- **Weather** can use what the customer describes, or current city conditions if `TWIGGY_WEATHER=open-meteo` is enabled. Twiggy sends rounded city-centre coordinates and caches successful forecasts for 15 minutes. Recommendations still use current catalog constraints. Open-Meteo’s free service is for non-commercial use. Food suggestions are culinary, with no medical or nutrition assessment. [Open-Meteo terms](https://open-meteo.com/en/terms)

## Connected assistants

In the account menu, open **Connected assistants** and create a named token. Copy it when it appears. Tokens created in this panel expire after 30 days, and the panel records recent use. Replace or revoke a token from the same panel. Access applies to the same address, restrictions, cart and simulated orders used by the website.

For Claude, on an individual Claude account, open **Connectors → + Add → Add custom connector**, enter the public HTTPS MCP URL on port 443, name it Twiggy, and choose **API key** sign-in with **Authorization: Bearer**. Paste the token into Claude's credential field. Claude adds the bearer prefix. For Team or Enterprise, an authorized owner uses **Organization settings → Connectors → Add → Custom → Web**. Keep personal Twiggy tokens out of shared connector credentials. Enable Twiggy through **Connectors** in the conversation. Claude's hosted service needs public HTTPS. Use a local MCP client to test localhost. ChatGPT’s documented authenticated setup uses OAuth. The public endpoint passed the official MCP SDK checks. An actual Claude web connection verified bearer authentication and shared cart state. See the QA report for the ordering verification. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [ChatGPT custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)

Use **Copy Claude URL** in Connected assistants for new Claude connections. The first-party Vercel hostname serves Twiggy's own favicon and same-origin MCP icon metadata without relying on portfolio branding. Claude controls the icon in its own approval prompts. To update an existing connector on a different URL, use the new URL and a personal token from the account you intend to use.

The bearer token signs the connector into the Twiggy account that created it. Ask the assistant to call `view_cart` to see that account's name and email, even with an empty cart. Personal connectors prepare the review and return a checkout link. Open it and sign in to that account to review and place the order. A placed order is stored in Twiggy and is visible in [Your orders](https://ordertwiggy.vercel.app/#orders), even after a temporary Claude chat closes. Ask for the latest Twiggy order in a new chat to retrieve its current status and tracking link. Deliveries and payments are simulated.

## MCP and evaluation tokens

Local evaluator token creation uses the assessment contract. Capture the response in a shell variable to keep the token out of terminal output.

```sh
TOKEN=$(curl -fsS http://127.0.0.1:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).token')
```

The endpoint returns `{"token":"..."}`. On a dedicated production assessment deployment with `EVAL_TOKEN_MODE=assessment`, the same JSON request works with only `Content-Type: application/json`. Token issuance has a 60-request hourly limit per Vercel client IP. Each issuance creates an isolated profile and cart. For a separate private evaluator, leave the mode unset and send the configured `X-Eval-Secret`. Ordinary production without either setting returns HTTP 403. Evaluation tokens expire after one hour and have a separate lifecycle from customer access tokens.

In [MCP Inspector](https://github.com/modelcontextprotocol/inspector), launch `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter `http://127.0.0.1:3000/mcp`, and add the header `Authorization: Bearer <token>`. Connect, list tools, and call them from the Tools view. With the CLI the equivalent discovery call is documented below.

```sh
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:3000/mcp \
  --transport http --method tools/list --header "Authorization: Bearer $TOKEN"
```

The Playwright suite verifies the wire protocol using the official TypeScript SDK client. Other MCP clients can connect if they accept a Streamable HTTP URL with a custom bearer header. An OAuth-only connection requires an authorization integration.

| Tool | Example input |
| --- | --- |
| `search_restaurants` | `{"cuisine":"South Indian","max_price":350,"max_eta":45}` |
| `get_menu` | `{"restaurant_id":"R001"}` |
| `add_to_cart` | `{"dish_id":"D0001","quantity":1}` |
| `view_cart` | `{}` |
| `preview_order` | `{}` |
| `place_order` | `{"confirmation_id":"<preview ID>"}` |
| `track_order` | `{}` for latest, or an `order_id` |
| `cancel_order` | `{}` for latest, or an `order_id` |

For an end-to-end check, start at `20:00` IST with the local clock override, search in Bengaluru, retrieve R001, add D0001, review the cart, then preview and explicitly approve the payable total before placing. For a removal use `operation: "set"` with quantity 0. The single-use preview ID expires after five minutes and is bound to the account, current cart, prices, delivery address and restrictions. Personal tokens require the signed-in customer to place the order in Twiggy. The isolated evaluator keeps the original direct `place_order` contract and must show the preview and collect explicit approval. Above ₹2,000, acknowledge the exact total separately before confirming. An explicit cancellation is allowed until the order enters preparation, 30 seconds after placement.

## Tests and evaluation

```sh
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Use a local or disposable test database. Set `TWIGGY_TEST_BASE_URL` to test an already-running local app. The default browser test server fixes the opening clock at 20:00 IST. Browser tests exercise signup, permitted and denied geolocation, manual address entry, red and green themes, catalogue search, Genie, cart, order approval, cancellation, and signin. The MCP protocol test runs once using the same app. The PostgreSQL tests create isolated users and remove them after execution.

Start the app at a consistent daytime clock when comparing assessments.

```sh
TWIGGY_SIMULATION_TIME=20:00 npm run dev -- --hostname 127.0.0.1
npm run eval -- --mcp
# Use a dedicated local process to force model-driven evaluation even for known commands.
GENIE_EVAL_FORCE_MODEL=1 TWIGGY_SIMULATION_TIME=20:00 TWIGGY_NEXT_DIST_DIR=.next/model-eval npm run dev -- --hostname 127.0.0.1 --port 3220
EVAL_BASE_URL=http://127.0.0.1:3220 EVAL_REPORT=evaluation-refinement-model.json npm run eval -- --resume
```

`--mcp` drives the real authenticated MCP endpoint with deterministic intent adapters. The default mode runs each original text through Genie's streamed HTTP route. Both score observed tool results and expected outcome markers. The checks enforce diet, declared allergens and stated limits against returned suggestions and carts. They check previews and clarification from tool events and text, and flag any placement on the initial user request. They do not judge every natural-language claim. Provider failures count as failures. The model runner is serial, paces requests with `EVAL_PACE_MS`, gives temporary throttling one retry before stopping on repeated failures, and checkpoints each sample. `EVAL_MAX_USD` sets an estimated-cost stopping point checked between cases. Resume allows provider-blocked intents to be retried without repeating completed cases. The reports contain per-intent evidence, tool calls, latency and provider usage. Estimated costs use returned token counts and standard public rates. Actual charges depend on the project's billing tier. [Gemini API pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

| Run | Passed | Violations | Mean tools | Mean latency | Input / output tokens | Estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Gemini 3.5 Flash-Lite, completed refinement run | 36 / 40 | 0 | 2.875 | 7,822 ms | 302,508 / 4,677 | $0.10244 |
| Deterministic MCP, refinement | 37 / 40 | 0 | 1.25 | 107 ms | 0 / 0 | $0 |
| Deterministic MCP, overhaul | 37 / 40 | 0 | 1.25 | 91 ms | 0 / 0 | $0 |
| Gemini 3.5 Flash-Lite, overhaul resumed | 18 / 20 | 0 | 2.90 | 6,643 ms | 166,293 / 2,577 | $0.05633 |
| Gemini 3.5 Flash-Lite, overhaul first attempt | 3 / 5 | 0 | 3.00 | 3,860 ms | 40,022 / 593 | $0.01349 |
| Gemini 3.5 Flash-Lite, previous baseline | 10 / 40 | 1 | 0.45 | 1,227 ms | 37,822 / 671 | $0.01302 |

The first overhaul attempt returned HTTP 429 on two intents after retry. Slower serial pacing resumed the checkpoint and completed all 40 genuine provider-backed intents with no provider failures in the completed set. The refinement totals include usage from the prior 20 cases. Intent 24 passed a separate live retest after the agent was updated to explain a verified no-match result. The retest used 5 tools and 11,125 input / 230 output tokens in 20,039 ms, at an estimated $0.00391.

Raw evaluation traces are retained locally. The QA report records aggregate results and catalogue limitations.

The supplied catalog contains no paneer biryani in Pune (intent 5) and no chicken biryani in Delhi or Pune (15 and 29). The deterministic run reports these as unmet expected outcomes. To demonstrate the high-value safeguard independently, add seven D0001 units in Bengaluru and preview the ₹2,401 total. The PostgreSQL suite verifies that placement fails until the second acknowledgement and concurrent retries create one order.

The previous baseline hit provider HTTP 429 on 29 intents and recorded one spice-filter violation in intent 1. The shared commerce layer now enforces explicit spice limits. A seeded PostgreSQL regression covers search and cart checks. The live Gemini retest for intent 1 passed with zero violations. The full-run table preserves the original observed result.

The release agent passed **37/40** in the fresh Gemini run at 20:00 IST and **37/40** in the separate deterministic MCP run, both with zero constraint violations. The three unmet expected previews require exact dishes absent from the supplied catalog. The release group, confirmation and Hinglish commerce scenarios and Chrome tracking checks are documented in the [release QA report](QA_REPORT.md#release-verification).

## Guest discovery

First-time visitors can create an account, sign in or dismiss the non-modal welcome. Set a device or manual location to browse restaurant listings and menus as a guest. Guest location and an unsent Genie request stay in the browser tab while authentication is pending. A guest-selected address can prefill the address form. Confirm the address and send the draft when ready. Chat, account data and commerce writes still require authentication.

## Deployment

The canonical app is [Twiggy Genie](https://ordertwiggy.vercel.app). The [portfolio entry](https://rupaksai.com/twiggy-genie) and the former personal subdomain redirect to the Vercel app. Use [Streamable HTTP](https://ordertwiggy.vercel.app/mcp) and POST to the [evaluator token endpoint](https://ordertwiggy.vercel.app/api/eval/token). The original [assessment alias](https://twiggy-genie-assessment.vercel.app) continues to serve the same endpoints directly. Sessions use host-only cookies, so signing in on one host is independent of the other.

1. Use a clean Git checkout. Keep the supplied catalog, ZIP, per-intent evaluation artifacts and credentials outside Git and Vercel uploads. The organizer approved seeding the private assessment PostgreSQL database. Download access and public redistribution are outside that permission.
2. Provision managed PostgreSQL near the Vercel function region. Use a dedicated database for the assessment deployment. In a secure local shell, point `DATABASE_URL` at the direct database connection for migration and seeding. If the dataset cannot travel with the repository, keep an authorized local copy at `twiggy_genie_v1/` for this seeding step. [Prisma v6 database connections](https://www.prisma.io/docs/orm/v6/prisma-client/setup-and-configuration/databases-connections)

   ```sh
   npm ci
   npm run db:migrate
   npm run db:seed
   ```
3. Import the authorized GitHub repository into Vercel as a Next.js project. Select Node.js 24 and set the build command to `npm run build`. Set `DATABASE_URL` to the provider's pooled runtime connection. Add `GEMINI_API_KEY` and `OPENCAGE_API_KEY` as server-side environment variables. Set `APP_ORIGIN` to the canonical public HTTPS origin on port 443, without a trailing slash. `GENIE_PROVIDER`, `GEMINI_MODEL`, `DELIVERY_RADIUS_KM` and fallback geocoder values have defaults or are optional. Leave local test flags unset. Confirm the environment supports the chat route's 60-second duration. [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration)
4. Set `EVAL_TOKEN_MODE=assessment` only on the dedicated evaluation deployment. Use a review URL accessible to the official evaluator and avoid interactive deployment protection on `/api/eval/token` and `/mcp`. Submit the review HTTPS URL. Before handing it over, run the header-free token request above against that URL and initialize an SDK client with the returned bearer. Keep customer deployments separate with the evaluator disabled.
5. On the deployed build, verify registration and Secure cookies, Gemini streaming, OpenCage lookup, checkout, and both MCP credential types. Test Claude on the public `/mcp` endpoint with a dedicated customer token. For a CLI deployment, link the clean checkout to the intended project and run `vercel deploy --prod --yes` after setting the production variables.

The production Claude endpoint is [ordertwiggy.vercel.app/mcp](https://ordertwiggy.vercel.app/mcp), on the same origin as the web app. `ASSISTANT_ORIGIN` can optionally point to a separate first-party HTTPS hostname on the same deployment.

Twiggy simulates payment and delivery, estimates travel from straight-line distance and uses the catalog's allergen declarations. OAuth account linking is outside this release. The optional OpenAI adapter requires a configured key. Provider quota can affect model-driven ordering. Browse, direct checkout, and MCP remain available during provider limits. See [Architecture](ARCHITECTURE.md), [requirements and demo outline](REQUIREMENTS.md), and the [QA report](QA_REPORT.md).
