# Twiggy Genie requirement traceability

Our source is the original “Twiggy Genie — Complete Development Instructions” brief, sections 1–23, and the supplied dataset README. IDs below refer to the numbered original sections. The release brief adds the R-series requirements. Status applies to the stated scope and evidence.

| Assessment area | Evidence |
| --- | --- |
| M1 · Accounts and preferences | §§6–7 cover registration, sign-in, profiles, account ownership and the isolated evaluator. Personal MCP cart and preview results identify the linked account. |
| M2 · Commerce and simulation | §8 covers discovery, menus, shared cart, checkout, order lifecycle and cancellation. Durable order links work independently of assistant chats. |
| M3 · MCP | §§9–10 cover the eight tools and published evaluator contract. Personal connectors use a signed-in Twiggy checkout for placement. |
| M4 · Genie | §§12–15 cover multi-turn recommendations, questions, cart edits, exact review and explicit approval. See release model evidence in the QA report. |
| M5 · Guardrails | §§10–11 cover ownership, expiry, replay, dietary and allergen checks, budget and high-value approval. |
| M6 · Evaluation | §17 covers the supplied dataset minimum of 25. The current deterministic run completed all 40, with 37 passes and zero constraint violations. The prior 40-intent Gemini run is reported separately. |
| G1 · Streaming and tool trace | §15 and R4 cover incremental Gemini output and readable tool activity. |
| G2 · Preference memory | R2 covers preferences inferred from delivered orders and reordering with current safety rules. |
| G3 · Live order tracking | R3 covers authenticated status events in Genie and saved order tracking in the Orders page. |

| ID | Requirement | Implementation and interface | Evidence | Status and remaining work |
| --- | --- | --- | --- | --- |
| 1.1 | Inspect existing workspace, dataset ZIP and extracted files. Preserve user files. | `twiggy_genie_v1/`, original ZIP, seed and README | Dataset equivalence audit and local file inspection | PASS |
| 1.2 | Configure Gemini under the canonical environment variable and protect its value. | `.env.example`, `lib/agent.ts` | Prior provider trace and worktree secret scan | PASS |
| 2.1 | Keep one maintainable project, reuse business rules, avoid placeholder code and unnecessary dependencies. | `app/`, `lib/`, `package.json` | Source review, strict TypeScript and lint checks | PASS |
| 2.2 | Validate trust boundaries. Use clear errors, reproducible tests and factual documentation. | `lib/contracts.ts`, `lib/db.ts`, tests and docs | HTTP checks, test output and separate evaluation reports | PASS |
| 3.1 | Use Next.js App Router, React, TypeScript, Tailwind, PostgreSQL, Prisma, Zod, Vitest, Playwright and official MCP SDK. | `package.json`, App Router, Prisma migrations | Production build and package audit | PASS |
| 3.2 | Use Gemini with SSE and support configurable OpenAI where practical. | `lib/agent.ts`, `POST /api/chat` | Gemini evaluation. OpenAI adapter passes TypeScript only | BLOCKED — EXTERNAL DEPENDENCY — optional OpenAI provider credential needed for interoperability verification. Gemini passed |
| 3.3 | Run locally and prepare for Vercel. | `next.config.ts`, README deployment section | HTTP and local production-mode verification | PASS for local readiness |
| 4.1 | External MCP, Genie and manual commerce use one backend and one cart. Simulate rather than integrate real payment or delivery. | `lib/commerce.ts`, `app/mcp/route.ts`, `/api/tools/*`, `/api/chat` | Real SDK, web checkout, shared-cart browser tests | PASS |
| 5.1 | Preserve valid records, original IDs, relationships, dietary flags, prices, locations and expected intents. Use reproducible idempotent seed and canonical source. | `prisma/seed.ts`, dataset JSON and README | Prisma deploy/seed on new database. 120 restaurants, 3,000 dishes, 40 unchanged intents | PASS |
| 5.2 | Treat catalog strings as untrusted, including malicious restaurant descriptions. Keep dataset unchanged. | `lib/commerce.ts`, `lib/agent.ts` | Posted tool results exclude descriptions. Dataset injection tests | PASS |
| 6.1 | Register, sign in and out. Secure password hashing, expiring sessions, safe HTTP cookies, validated auth and rate limits. | `lib/auth.ts`, `/api/auth/*` | Browser login/logout, PostgreSQL auth, cookie assertions | PASS |
| 6.2 | Profile, delivery locations, city, saved diet for veg/Jain/egg/nonveg, allergens and default budget with normalized evaluator terminology. | `lib/contracts.ts`, `lib/addresses.ts`, `/api/profile`, `/api/addresses` | OpenCage browser evidence, diet combinations, address ownership and checkout invalidation | PASS |
| 6.3 | Owner-specific carts, profiles, orders and confirmations. Protect secrets and rate-limit token creation, chat and writes. | `lib/auth.ts`, `lib/db.ts`, `lib/commerce.ts`, `app/api/[...action]/route.ts` | HTTP assertions, concurrent checkout and credential tests | PASS |
| 7.1 | `POST /api/eval/token` accepts original JSON, creates a fresh isolated profile, returns a usable MCP bearer. Protect production without incompatible parameters. | `EVAL_TOKEN_MODE=assessment`, evaluator route | Header-free production-mode SDK run and default-mode 403 | PASS |
| 8.1 | Search and restaurant detail/menu, ratings, cuisine, diet, Jain, allergens, price, spice and ETA filters. | `search_restaurants`, `get_menu`, `lib/commerce.ts` | PostgreSQL catalog filters, real protocol and browser browsing | PASS |
| 8.2 | Availability, hours, service radius, prep plus distance ETA, correct minor-unit totals, add/update/remove. | `lib/location.ts`, `lib/commerce.ts`, CartPanel | PostgreSQL tests, location diagnostics and browser ordering | PASS |
| 8.3 | Preview, place, track, cancel, persistent lifecycle and concurrent transactions. Document cancellation eligibility and serverless behavior. | `lib/commerce.ts`, `/api/checkout`, `/api/orders` | Lifecycle threshold and cancellation tests, placement race | PASS |
| 9.1 | Official Streamable HTTP `/mcp` with bearer identity, discovery, descriptions, validated schemas and structured errors. | MCP route, `lib/contracts.ts` | Official SDK HTTP initialization, discovery and error checks | PASS |
| 9.2 | Provide exact tools `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. | Same tool definitions for agent, web and MCP | All eight exercised against real HTTP with customer and evaluator tokens | PASS |
| 9.3 | Document local setup, test token, Inspector, authorization header, tool discovery and full order example. Preserve future external connection path. | README and Connected assistants | Official reference review and SDK result | PASS for local contract |
| 10.1 | Opaque, expiring, single-use confirmation bound to owner, snapshot, price and cart revision. Race-safe consume and placement. | `lib/commerce.ts`, `Confirmation` | Forgery, expiry, replay, ownership, stale cart and concurrent transaction checks | PASS |
| 10.2 | Genie waits for explicit approval of the exact review. Extra acknowledgement above ₹2,000, safe retry. | `lib/agent.ts`, `app/order-ui.tsx`, `lib/conversations.ts` | UI and PostgreSQL confirmation tests, historical replay tests | PASS |
| 11.1 | Fail closed for diet, Jain, allergies, missing safety information, closures and invalid quantities/prices. Hard budget and spice limits enforced in code. | `restriction`, `makeCart`, `ensureCart`, lock/revision checks | Commerce, protocol and seeded adversarial checks | PASS |
| 11.2 | Resist injected catalog instructions, cross-account orders, invalid confirmation and unsafe model mutations. Explain unavailable options honestly. | Shared tools, model exclusion of place/cancel, sanitized tool payload | Model evaluation, adversarial and SDK checks | PASS |
| 12.1 | Multi-turn natural language, clarification, grounded choices and edits, view cart, review, confirm, track and clear errors. | `lib/agent.ts`, `/api/chat`, history and structured cards | Local replay, provider evaluation, checkout tests | PASS for covered cases |
| 12.2 | Persistent bounded context and tool calls, retries, tokens, timeouts, concurrency and cost controls. | `lib/conversations.ts`, provider and runner limits | Interrupted chat, idempotency and run checkpoint evidence | PASS |
| 13.1 | Brand, navigation, location and profile, chat, suggestions, readable trace, real loading/errors, desktop cart rail and mobile drawer. | `app/page.tsx`, `app/globals.css`, cart and Genie components | Desktop/mobile E2E and Chrome evidence | PASS |
| 13.2 | Responsive desktop, tablet and mobile without horizontal overflow. Keyboard and accessibility. | Responsive layout, native controls, reduced motion, semantic labels | Responsive E2E and manual Chrome checks | PASS for tested viewports and controls |
| 14.1 | Manual restaurant search, cuisines, diets, ratings, menus, categories, prices, allergy labels and add-to-cart. Share cart with Genie. | Discovery, menu panels and shared commerce | Existing manual-to-Genie Playwright checkout | PASS |
| 14.2 | Use legitimate representative images. Preserve attribution and avoid unrelated marketplace features. | `public/food/SOURCES.md`, `app/food.tsx` | Food-family coverage audit and license review | PASS — photos can repeat across cities |
| 15.1 | Actual provider streaming when supported, tool activity with meaningful statuses and sanitized technical detail. | Gemini streaming adapter, `/api/chat`, GenieActivity | Provider consumption and event rendering. Tool-aware text is buffered until available | PASS — three streamed text events observed. Switching chats is disabled while a turn is active |
| 16.1 | Automated auth, user scope, catalog, ETA, closed venue, cart, diet, Jain, allergens, price, approval edge cases, status, cancellation and injection tests. | `tests/commerce.test.ts`, HTTP smoke and Playwright | Vitest and HTTP test logs | PASS |
| 16.2 | Real PostgreSQL and real MCP protocol, plus browser and agent cart/approval tests. | Existing suites and official SDK smoke | Local production and developer server evidence | PASS |
| 17.1 | Reproducible end-to-end script for at least 25 supplied intents. Track success, violations, tools, timing, tokens and price. | `scripts/evaluate.ts`, ignored run reports | Earlier full 40 and targeted report, unmodified scorer | PASS for mandatory minimum |
| 17.2 | Diagnose and report evaluation failures, keep deterministic and model metrics separate, provide a walkthrough example. | README, QA report, demo outline below | Exact dish absence reproduced against dataset. Refusal/budget retests | PASS |
| 18.1 | Ignore environment secrets, builds, dependencies, private keys, logs, data dumps and temporary files. Placeholder environment file. Scan before publishing. | `.gitignore`, `.env.example` | Git, frontend bundle and evidence scan | PASS |
| 18.2 | Validate and authorize, bound request sizes, rate-limit, protect cookies, guard SQL, avoid internal error leaks. | `lib/db.ts`, `lib/auth.ts`, route schemas and transactions | HTTP error/body limits, user isolation, cookie and SQL review | PASS |
| 19.1 | README for install, database, seed, env, tests, evaluation, tokens, Inspector, confirmation, deploy and limitations. | README and this matrix | Documentation review | PASS |
| 19.2 | Architecture, components, relationships, commerce, MCP, agent, auth, approval, simulator, streaming and deployment tradeoffs. | ARCHITECTURE.md | Source-to-document review | PASS |
| 20–22 | Develop and verify locally, run lint/type/build, real browser, dataset import, tools, isolation, guardrails and evaluation, and report gaps. | Runbooks, application, suites and QA report | Local release evidence and latest output below | PASS for local execution. External exceptions listed below |
| 23.1 | Provide local commands, architecture, actual results, limitations, secret scan and exact GitHub/Vercel handoff. | README, ARCHITECTURE, QA and this matrix | Reviewed handoff | PASS for locally documented steps |
| 23.2 | Keep publication and deployment pending approval. | Git and deployment instructions | Local-only changes | AUTHORIZED — publish source and seed the private assessment database. The dataset and raw evidence remain excluded |

## Release additions

| ID | Requirement | Implementation and interface | Evidence | Status and remaining work |
| --- | --- | --- | --- | --- |
| R2 | Learn from delivered orders across sessions. Preferences, history-based suggestions, safe reorder and disable/clear controls. | `lib/food-memory.ts`, `addMeal`, `/api/food-memory`, Account preferences | PostgreSQL memory and rollback tests | PASS |
| R3 | Integrated automatic chat order tracking, all stages, cancellation, refresh, reconnection and shared account orders. | `ConversationTracking`, persisted order reference and authenticated tracking route | Existing lifecycle tests and release Chrome elapsed-time workflow | PASS |
| R4 | Verify provider streaming, real tool event visibility, interruption and idempotent retry. | SSE, GenieActivity and chat leases | Previous interruption and fresh model tests | PASS — real Gemini yielded three text events across 108 ms. Existing interrupted-turn recovery covered |
| R5 | Voice start/stop/review/edit/cancel, permissions and unsupported browser, optional spoken replies. | VoiceInput, SpeechRecognition, speech synthesis | Browser test uses injected recognition events | PASS — desktop and mobile browser recognition events plus user-confirmed physical transcription on local Chrome |
| R6 | Hinglish ordering, quantities, allergies, filters and unambiguous confirmation. | Ordering-intents language normalization and Gemini context | Provider and commerce bonus cases | PASS — three real Gemini discovery/restriction probes, and local quantities, confirmation, tracking and cancellation |
| R7 | Group composition, group-wide allergen exclusion, Jain/diet, per-person and total price, same cart and high-value approval. | Group intent parsing, shared search, atomic meal addition and preview | Unit and PostgreSQL checks, Chrome plan | PASS for covered group planning and explicit approval cases |
| R8 | Weather food suggestions, current observations, caching, explicit conditions and graceful fallback. | Open-Meteo integration, existing search filters and city-centre coordinates | Weather classification tests and live request | PASS for the non-commercial demo |
| R9–R10 | Complete commerce and adversarial guardrail audit. | Shared commerce, schema, locks, official SDK and auth | Unit, HTTP and protocol checks | PASS for existing coverage |
| R11.1 | Customer credential names, hash, expiration, last use, replacement, revocation, user scope. | `PersonalMcpToken`, Connected assistants | Credential and real SDK integration checks | PASS |
| R11.2 | Claude custom web connector bearer configuration. | Connected assistants and first-party HTTPS origins | Actual Claude web connection and official SDK tests. See current customer approval and branding status in the QA report. | Bearer authentication verified. Claude's approval icon on the separate origin requires a fresh Claude check. |
| R11.3 | Distinguish OAuth-only ChatGPT from direct bearer clients. | Connected assistants and README | Official documentation check | PASS for disclosure. OAuth not required by the original assessment |
| R12 | Preserve approved theme and UX, representative licensed photos. | Existing components and new inline UI | Existing imagery audit and browser screenshots | PASS for approved visual scope |
| R13 | Fresh final Gemini 40 and separate bonus evaluations, approved budget. | Evaluation script and reports | See QA report | PASS — 37/40 fresh Gemini, zero violations, 4/4 separate Gemini bonus probes and 37/40 deterministic MCP |
| R14 | New, returning, group, voice, Hinglish, tracking, MCP and security journeys across desktop/mobile. | Chrome and Playwright | See QA report and recordings | PASS for covered browser journeys. See R5 for the physical mic verification |
| R15 | Prepare PostgreSQL, Vercel, production variables and compliant seeding. | README deployment steps, `.env.example`, Prisma migrations | Local migration, build and production-mode smoke test | PASS — Vercel and private Neon assessment database verified over HTTPS |
| R16–R19 | Code quality, full verification, docs, evidence and truthful final gate. | Test suite, docs and matrix | See QA report | PASS for covered local checks. See the customer refinement evidence for deployment checks |

## Demo walkthrough

1. Sign in to a test account, select a confirmed delivery address and set the account diet and allergies.
2. Ask for food under a strict total budget and open Genie’s tool activity. Compare the recommendations with Discover.
3. Ask for a mixed group meal and add it to an empty cart. Review the current total, then explicitly confirm. Observe automatic chat tracking.
4. Show completed-order memory and prepare a fresh reorder. Change an allergy and demonstrate that an old dish cannot bypass it.
5. Demonstrate Hindi or Hinglish input, and review an editable voice transcript before sending.
6. Generate a disposable MCP credential, connect the Inspector and demonstrate the shared cart. Revoke the credential afterward.
7. Discuss the exact-dish catalog limitation and the change that stopped reporting an unrelated menu when an allergen-restricted dish had no match.


## Onboarding and domain release

| Requirement | Verification |
| --- | --- |
| Dismissible first-visit welcome and guest discovery | Desktop and mobile Playwright cover dismissal, refresh, denied location, manual location, public menus and draft preservation through signup. |
| Canonical domain and original assessment alias | The primary app runs at ordertwiggy.vercel.app. The assessment alias remains directly available. The portfolio entry and former personal subdomain redirect to the Vercel app. |
| Claude | The official SDK and the actual Claude web client are verified separately. See the QA report for the current account status. |
