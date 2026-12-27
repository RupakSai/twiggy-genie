# Twiggy Genie QA

## Vercel primary domain

The canonical web app, account checkout links and Claude endpoint use `ordertwiggy.vercel.app`. The requested `twiggy-genie.vercel.app` belongs to another project. The assessment alias remains available for the original evaluator. The previous custom subdomain redirects to the Vercel app. Existing Claude connectors need the new URL to obtain independent branding.

## Connected account and checkout review

- The reported ₹231 Masala Dosa (Special) order is a real record in the simulator. A read-only production lookup identified the dedicated Twiggy Claude QA account as its owner. The existing personal token supplied Twiggy authentication even when the browser had no Twiggy session.
- Personal MCP cart, checkout and successful tracking results now identify the linked account. Personal MCP placement returns a checkout-required error. The associated link requires a Twiggy browser session for the same owner and displays the exact saved preview. The evaluator's published direct placement flow remains available to isolated evaluator profiles.
- The browser regression verifies that bearer-only approval and a different browser account both fail, the linked customer can approve the reviewed total, the confirmation cannot be replayed, and reopening a tracking link after checkout closes still finds the order. Genie now subscribes to authenticated order status events.
- The separate first-party Claude hostname serves the Twiggy favicon and advertises same-origin Twiggy MCP branding. The portfolio's icon is independent. Existing Claude integrations may still display branding cached for their old URL. Verify the rendered approval prompt in a fresh Claude connection before marking it passed.
- The deterministic run completed all 40 intents at 20:00 IST with 37 passes and zero constraint violations. The three expected previews still require exact dishes absent from the supplied catalog. The earlier Gemini run remains separate. No new Gemini spending was used for the deterministic check.

## Onboarding and canonical domain

- Desktop and mobile onboarding regressions cover guest dismissal, permission denial, manual location, read-only browsing, menu persistence, and the Genie draft through registration and address confirmation. Guest requests share catalog filtering with the authenticated app. The welcome stays hidden for signed-in visitors.
- The canonical hostname is attached to the existing Vercel project. Vercel accepted the Hostinger CNAME and serves valid HTTPS. The original assessment origin remains assigned to the same project.
- Production Chrome passed first-visit onboarding, guest discovery and persistence on desktop and mobile. Live OpenCage reverse lookup used browser-provided test coordinates. The final local suite passed 36 PostgreSQL tests and 12 browser tests, with two duplicate mobile MCP checks skipped. Lint, type checking, production build, dependency audit and secret scan passed.
- Both portfolio paths return a redirect to the canonical application. The portfolio home, Legal AI and JobScope still responded. Both app origins accepted their own browser requests and rejected a foreign browser origin. The official SDK ran all eight tools against both hosts with customer and evaluator credentials, covering shared state, account isolation, one-time confirmation, expiry, and revocation.
- In the actual Claude web client, Twiggy Genie authenticated using personal bearer credentials. Claude called search, menu, add-to-cart, view-cart and preview through the canonical endpoint. Its ₹184 vegetarian Idli Sambar appeared in the Twiggy web cart and no order was created before explicit approval.

## Customer refinement and deployment round

- History requests now read account orders directly. A seeded PostgreSQL regression verifies account scope, selection of the second order, restaurant-specific reopening, an empty cart on a closed restaurant and a fresh preview when open.
- Genie shares one compact assistant footer for playback and tool details. Native recognition shows an inline waveform and edits the same composer draft. The user confirmed a physical microphone test in Chrome on port 3000. Automated desktop and mobile tests separately inject recognition results and permission errors.
- Seeded the isolated free-tier Neon assessment database using five migrations and the privately supplied catalog. A direct PostgreSQL query verified 120 restaurants and 3,000 dishes. The public source excludes the ZIP, catalog and raw evaluation reports.
- New Gemini retest passed 11/11 with 11 live provider completions, zero violations, mean latency 3.4 seconds and an estimated cost of $0.02259. A separate final-code deterministic MCP run passed 37/40 with zero violations. The three catalog gaps are documented below. The fresh 40-intent Gemini result below belongs to the preceding release build. Four separate live bonus probes passed, covering mixed-language diet, budget, allergens, spice, ETA and streamed follow-up. These probes used an estimated $0.00598.

The production Chrome pass exposed a sign-in dialog that could reopen in registration mode after logout. It now opens in sign-in mode and passed the public retest. The final visual review moved the glow behind the white composer. Desktop and mobile Playwright passed ten tests with two duplicate mobile MCP checks skipped. All 36 PostgreSQL-backed tests, lint, type checking and the production build passed. Headed Chrome passed sign-in, live OpenCage forward and reverse lookup, saved addresses, vegetarian modes, navigation, chat persistence, shared cart, checkout, cancellation and reduced-motion mobile layout. Deterministic scenarios passed four-person mixed-diet group planning, peanut exclusion, Jain per-person budgets, high-value acknowledgment, Hinglish quantity edits, tracking and cancellation. The official SDK verified all eight tools with both local credential scopes, shared cart and orders, expiry, revocation and single-use confirmation.

The public assessment URL is [Twiggy Genie](https://twiggy-genie-assessment.vercel.app). The public evaluator accepted the original header-free profile request and the MCP endpoint rejected anonymous use. The official SDK called all eight tools on HTTPS with both credentials. During closed service it verified empty-cart and invalid-confirmation guards, tracked and cancelled isolated order fixtures, and checked account isolation, token expiry and revocation. At 10:01 AM India time, a second public SDK run used open menus and passed actual checkout, account isolation and concurrent single-use confirmation with both credential types. The customer SDK run verified shared cart and orders with the web app. Public Chrome observed 13 genuine Gemini text chunks on a recommendation turn, then passed the visible cart, explicit order review and approval, tracking and cancellation. The first public Chrome stream independently emitted 11 chunks.

## Release verification

| Run | Result | Constraint violations | Metrics |
| --- | --- | ---: | --- |
| Fresh Gemini 3.5 Flash-Lite, release agent, 20:00 IST | **37/40 passed**, 40 completed | 0 | 92 tool calls, mean 2.3 per intent. Mean latency 4,708 ms. 219,314 input and 3,140 output tokens. Estimated $0.07364. Zero provider failures. |
| Release deterministic MCP, 20:00 IST | **37/40 passed**, 40 completed | 0 | 50 tool calls. Mean latency 77 ms. No model usage. |
| Live Gemini bonus probes | **4/4** | 0 observed | Three constrained Hinglish searches and a streamed clarification in Hindi/Hinglish. Three genuine text events arrived across 108 ms in the clarification. |
| Release group and Hinglish commerce scenarios | **4/4** scenario groups | 0 observed | Mixed group, budgets, Jain meal, explicit approval, multiple cart edits, tracking, cancellation and an unsupported allergy refusal. |

Fresh Gemini used a separate test database and the local 20:00 IST test clock. The release scoring report contains all 40 intents from one run. An earlier five-intent attempt used $0.01293 in recorded estimated spend. It was restarted after a final group-safety change, and its outcomes were excluded from the 40-intent result. Including the four live bonus probes and the abandoned attempt, recorded token estimates total **$0.08957** against the $0.15 authorization. An in-flight call at the restart may be charged separately. The only failures in either 40-intent score were the three supplied-catalog gaps. Pune has no exact paneer biryani for intent 5. Delhi and Pune have no exact chicken biryani for intents 15 and 29. The independent high-value test used a real available group cart.

### Browser and commerce

- Headed Chrome on port 3000 passed registration, live OpenCage forward and reverse lookup, saved-address edit, default and switch, discovery, all vegetarian mode states, composer and navigation, history, shared cart and quantity, explicit checkout, order cancellation, logout, and separate mobile sign-in. Reverse lookup used injected coordinates. No page errors were observed. Full customer Chrome recording and desktop/mobile tracking captures are in the local evidence directory.
- The returning-customer flow exercised inferred preferences, switching personalization off and on, and reordering to a fresh preview without placing. PostgreSQL checks covered completed versus pending or cancelled orders, account separation, clearing the learning window and transactional rollback when a past meal conflicts with current restrictions.
- The live chat card traversed all five stages with real elapsed time using a dedicated 75-second order fixture. The browser refreshed, minimized Genie, went offline, reconnected, and saw delivery without another chat turn. Two simultaneous cards, accelerated lifecycle, cancellation, reopening an older thread and cross-account HTTP rejection passed separately.
- Desktop and mobile voice tests injected browser recognition results and permission errors. The transcript remained editable and never auto-submitted. Headed Chrome exposed its native recognizer but returned “No speech was recognized” with a synthetic audio source. Actual physical microphone transcription remains unverified.
- Open-Meteo returned real data for the Hyderabad city grid point. Mocked rain, heat, cold and rate-limited responses verified classification and fallback. The browser exercised a weather-aware request.
- The official SDK checked all eight visible tool schemas and operations using customer and evaluator credentials on port 3000 and a local production build. Diet and allergy filtering, customer and evaluator isolation, expired/revoked tokens, cart and order synchronization, foreign confirmations, and concurrent placement were exercised. Production assessment mode accepted the original JSON with no extra secret header.

### Release engineering

Prisma applied five migrations to an isolated PostgreSQL database and imported the original 120 restaurants and 3,000 dishes. A second migration was a no-op with no schema drift. The Node.js 24 build, lint, TypeScript, 35 Vitest checks, eight core Playwright checks and two voice checks passed. Two duplicate mobile protocol checks were skipped. The dependency audit reported zero vulnerabilities. Production set Secure, HttpOnly and SameSite flags on session cookies. Source, index, browser bundle and local QA text were scanned for configured secrets. Evidence is under ignored `tmp/release/`.

Public Vercel routing, managed connection pool behavior and Claude connectivity require the target deployment. The optional OpenAI adapter has no configured credential for live testing. Physical microphone capture was unavailable. Dataset publication depends on redistribution permission. Exact provisioning and setup steps are in [README](README.md#deployment). Full traceability and the demo walkthrough are in [REQUIREMENTS.md](REQUIREMENTS.md).

## Prior local regression

## Final regression and deploy review

| Run | Result | Constraint violations | Estimated Gemini spend |
| --- | --- | ---: | ---: |
| Fresh Gemini, unchanged baseline build | 34/40 passed (85%), all 40 completed | 0 | $0.08151 for scored responses |
| Final-code Gemini retest, fixed 20:00 IST | 13/13, including all seven previously unattempted cases and all four earlier corrections | 0 | $0.02553 |
| Deterministic MCP, fixed 20:00 IST | 37/40 | 0 | $0 |
| Local ordering conversation replay | 20/20 | 0 | $0 |

The complete Gemini run was started fresh and resumed against the same build after local disk exhaustion. It used the real India clock, and the session gap moved the resumed portion into late-evening service hours. Intent 1 also had an initial Gemini busy response with recorded input and output. Including that discarded attempt, the round has **$0.10778 in metered estimated spend**. The interrupted disk-error turn could not be metered from its incomplete stream. The runner now saves checkpoints atomically and carries discarded, metered attempts into its resume budget. The two Gemini results are separate. The remaining authorization was below the observed cost of a second full run.

| Baseline misses | Finding |
| --- | --- |
| 1 | Late-evening searches found closed matches and the agent could not preview a live order. With the final code and the controlled service clock, Gemini found an eligible spicy vegetarian dish, added it and previewed it. |
| 33 | Gemini broadened away from the requested egg dish and reported another menu's opening time. The first search now retains a recognized dish, preserves its failure reason, and blocks silent substitutions. The retest refused the egg request and surfaced compatible alternatives. |
| 34 | The cheapest available dessert exceeded the cap. The response stated the price but did not directly say that no dish fit. The no-match response now explicitly names the budget constraint. |
| 5, 15, 29 | The supplied catalog contains zero exact paneer biryani matches in Pune and zero chicken biryani matches in Delhi and Pune. Expected previews require these absent dishes. The high-value acknowledgement still passes for an available cart. These are also the three deterministic misses. |

All four previously corrected cases (3, 4, 8, 22) passed both Gemini runs. Cases 34–40 all completed with provider usage in both runs. Case 34 passed after the empty-result wording fix. No catalog data, expected outcomes or scoring rules changed.

Headed Google Chrome on port 3000 covered registration, logout and login, live OpenCage forward and reverse requests, saved addresses, local discovery, both vegetarian modes, streamed Genie replies, conversation switching and refresh, a desktop-to-mobile sign-in, the floating composer, restored scroll position, cart and quantity changes, explicit checkout, tracking, cancellation and the Connected assistants panel. Reverse lookup used an injected browser position. Recorded transitions were reviewed and the mobile context exercised reduced motion. The full browser suite passed eight checks with two duplicate protocol checks skipped. Chrome emitted no hydration or page errors. Physical-device GPS and keyboard behavior remain outside the browser emulation.

The real SDK tested all eight tools with evaluator and personal tokens on port 3000 and on the local production build. It covered account isolation, diet and allergens, bidirectional cart sync, order history, expired and revoked credentials, foreign confirmations and concurrent single-use confirmation. Production assessment mode accepted the original header-free JSON. Ordinary production returned HTTP 403 with the evaluator disabled. Validation used dedicated test accounts. The Claude instructions match its documented API-key bearer setup over HTTPS on port 443. Public Claude connectivity remains pending. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

All four PostgreSQL migrations applied to an empty database, a second migrate was a no-op, the seed imported 120 restaurants and 3,000 dishes, and Prisma found no schema drift. The final build and 31 unit and integration checks passed on Node.js 24. Lint, type checking, dependency audit and secret scan passed. Vercel networking, pooled runtime connections and the HTTPS deployment remain to be verified on the target infrastructure. The supplied catalog has no redistribution license. The image credits record 24 Creative Commons photographs, including the license and creator of each adaptation. [Food photography sources](public/food/SOURCES.md)

Evidence is in the ignored `tmp/final-audit/` directory. Before publishing, confirm dataset rights, then follow the [deployment steps](README.md#deployment). Leave the assessor-only mode on a separate deployment and verify the public SDK and Claude afterward.

## Earlier QA record

## Environment and method

Tested the running app at `127.0.0.1:3000` using Google Chrome, headed Chrome with isolated browser profiles, Playwright, and the local PostgreSQL catalog. Representative openings were tested against the live IST clock and the isolated 20:00 IST test clock. Tests used synthetic users and addresses. The migration copied existing delivery records into the address book. No test action wrote to a personal account. The address migration backfilled the saved-address pointer.

The user previously verified branding, discovery, registration, sign-in, sign-out, invalid credentials, profile persistence, dietary and allergy updates, location permission, vegetarian themes, cuisine search, price and rating filters, and filter reset. This pass prioritized error scope, addresses, ordering, and server enforcement.

## Defects and fixes

| Status | Reproduction and correction |
| --- | --- |
| PASS | An incorrect password produced HTTP 401 and two copies of the same alert in Chrome. The action handler wrote to both the page and modal error state. Modal actions now own their feedback, clear it on form switches and reopen, and reject duplicate submissions while busy. |
| PASS | Manual address entry without a provider or explicit pin used a city-centre estimate. The editor now identifies that fallback before saving. Device accuracy is checked, old pins need explicit confirmation after address edits, and configured lookup offers matching results. City-only provider results are filtered out. |
| PASS | Saved addresses support Home, Work, Other and custom labels, plus add, edit, select, remove and default actions. Address writes and checkout share a lock. The active address updates discovery and cart validation, keeps cart items, and invalidates stale confirmations. Ownership is checked on all saved-address writes. |
| PASS | Genie ignored a numeric budget immediately followed by a period. The parser now handles sentence endings and examines later money limits when an ETA appears first. Live price and ETA replays passed after the fix. |
| PASS | Genie now recognizes the tested first-recommendation, remove-one, and final-review phrases. Broad food requests clear stale dish scope. Ambiguous generic orders ask for clarification. |
| PASS | The assessment profile setup initially returned 422 after location handling moved to saved addresses. The legacy profile API now writes through the saved-address transaction. The assessment runner was restarted with a fresh checkpoint. |

## Browser, commerce, and resilience

| Status | Checks and evidence |
| --- | --- |
| PASS | Headed Chrome on port 3000 used the saved-address picker and opened Biryani, Healthy and Seafood menus. It compared database prices, dietary tags, spice and ETA calculations. There were zero hydration or page errors. |
| PASS | Headed Chrome checked 360, 390, 430, 768, 1024 and 1440 px for saved-address dialog fit, viewport overflow and Genie dock containment. It submitted Genie by keyboard, recovered after simulated stream failure, refreshed the transcript and cleared it with New chat. |
| PASS | Server tests checked all 12 saved diet and browsing-mode combinations with an allergen restriction, pure-menu availability, address ownership and cart revalidation. Existing checkout tests covered strict budgets, closed restaurants, high-value acknowledgement, stale, expired, consumed and foreign confirmation IDs, concurrent checkout and order isolation. |
| PASS | Five browser checks covered account flows, denied and granted device location, saved-address persistence and changes, discovery, vegetarian theme, the shared Genie cart, checkout and cancellation. The local MCP regression checked all eight tools and bearer scope. A duplicate mobile MCP check was skipped by design. |
| PASS | Simulated throttling and an interrupted stream displayed localized feedback and recovered in headed Chrome. Device and lookup tests used injected coordinates and mocked provider responses. |
| PASS | Live OpenCage forward and reverse lookup, candidate selection, pin confirmation, saving, editing, switching and default address selection. The adapter tests cover upstream error and quota responses. |
| PASS | 27 additional HTTP assertions covered invalid PIN, quantity, ID and client price, foreign cart and address data, expired sessions, concurrent checkout, catalog instruction text, all five persisted lifecycle stages and late cancellation. Synthetic order timestamps were adjusted to inspect stage transitions through the tracking and history APIs. |
| PASS | A deliberately broken image request left the card and menu usable in Chrome. |
| NOT TESTED | Physical mobile keyboard and GPS, Claude and ChatGPT cloud connectivity, production deployment, and a full wall-clock wait through delivery. The SDK tested the real local MCP endpoint. |

## Live OpenCage and Chrome

The local instance was restarted with the server-side key. The real forward adapter returned plausible suggestions in all six supported cities. These public landmarks exercise the area-match path. Offsets compare the selected candidates with public landmark reference points. They do not measure house-level accuracy.

| City | Public landmark | Candidates | Selected offset |
| --- | --- | ---: | ---: |
| Hyderabad | Charminar | 1 | 7 m |
| Mumbai | Gateway of India | 1 | 10 m |
| Bengaluru | Cubbon Park | 2 | 13 m |
| Delhi | India Gate | 1 | 4 m |
| Pune | Shaniwar Wada | 1 | 14 m |
| Chennai | Chennai Central | 1 | 90 m |

Headed Google Chrome selected and confirmed the Charminar pin and reverse-geocoded a known injected browser position. An unrelated landmark result in Bengaluru illustrates why the UI presents candidates for customer confirmation. A nonsense address returned no candidates, an incomplete address returned 400, and an immediate repeat hit Twiggy's 429 limiter. Provider 429, 402 and network failure were exercised with adapter mocks. Saved-pin discovery served the selected city. Editing address details dropped an unconfirmed old pin. PostgreSQL tests checked destination changes against distance, cart eligibility and stale confirmations.

## Delivery diagnostics

At 18:53 IST, both synthetic pins queried the same 20 Hyderabad restaurants. Straight-line range was checked against the stored pins and source restaurant coordinates. Nearest sorting and the distance-based ETA calculation matched the catalog data.

| Test location | In 15 km | Open | Closed, enabled | Disabled in range | Excluded by saved diet | Excluded by pure-veg mode |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Central Hyderabad | 20 | 19 | 0 | 1 | 0 | 19 |
| Eastern Hyderabad | 8 | 8 | 0 | 0 | 0 | 8 |

The dataset contains no fully vegetarian menus. The green pure-mode empty state offers the vegetarian-dishes setting. The test locations used synthetic pins. No private coordinates or addresses are included here. Range stays at 15 km and ETAs are estimates.

## Real Genie

**PASS.** The earlier local conversation replay passed 20 checks using the actual catalog. It covered basic discovery, budgets, ETA, spice and peanut exclusions, Jain dishes, pure-menu limitations, broadening, unavailable food, and clarification. A real Gemini turn found a dairy-free breakfast. The sequence then added the first recommendation, incremented and decremented it, selected a less spicy replacement, reconciled the cart, previewed the payable total, required explicit confirmation, placed one simulated order, tracked it, and cancelled it. Routine commands used deterministic paths through the shared tools. The provider-backed search used live Gemini. The latest pass repeated 20 checks on normal deterministic Genie routes backed by the same live PostgreSQL catalog. It selected dairy-free idli, added it, changed quantity twice, replaced it with a milder dish, previewed ₹270, confirmed once, tracked and cancelled. Both replay runs are separate from the fresh Gemini evaluation.

## Image coverage

**PASS** for representative coverage, attribution and local asset validation. **FAIL** against the aspirational target of 120 distinct restaurant photos. All 120 catalog restaurants have representative artwork, with 55 distinct images used in the restaurant card audit and 20 distinct images in each city. All 3,000 dish records map to food families. The 62 thumbnails total about 2.0 MB, including 24 Wikimedia Commons photos with per-file credit, license and modification details. This pass added fish fry, prawn curry and crab curry photos. The synthetic catalog uses representative images, with reuse for relevant dishes and across cities. [Photo credits](public/food/SOURCES.md).

## Evaluation and final verification

| Run | Requested | Attempted | Completed | Passed | Failed | Provider-blocked | Success | Violations | Mean calls | Mean latency | Estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| QA Gemini 3.5 Flash-Lite | 40 | 33 | 33 | 26 | 7 | 0 | 78.8% | 0 | 1.94 | 7,358 ms | $0.05002 |
| Latest deterministic local MCP | 40 | 40 | 40 | 37 | 3 | 0 | 92.5% | 0 | 1.25 | 398 ms | $0 |
| Previous completed Gemini run | 40 | 40 | 40 | 36 | 4 | 0 | 90.0% | 0 | 2.88 | 7,822 ms | $0.10244 |

The latest fresh Gemini checkpoint remains at 26 of 33 completed, with zero constraint violations. It reached the existing $0.05 estimated cap. The earlier complete 36 of 40 run used a different build and budget. Using its token counts and the runner's pricing assumptions, the seven remaining cases would add an estimated $0.0155. Rechecking the four fixed cases through forced Gemini would add an estimated $0.0097. Actual costs may vary.

| Intents | Finding and current verification |
| --- | --- |
| 3 | The trace declined the shellfish request, but the refusal wording did not satisfy the scorer. The local Genie retest produced an explicit refusal without a cart mutation. |
| 4 | The trace treated an ambiguous request as browsing. The normal Genie path now asks for more detail without changing the cart. The provider path withholds tools for recognized clarification requests. |
| 5, 15, 29 | Database and search checks found zero exact catalog matches for Pune paneer biryani or Delhi/Pune chicken biryani. The expected exact-item previews remain unmet. The independent ₹2,401 checkout test verifies the second acknowledgement requirement. |
| 8, 22 | The trace treated a named dish for two as browsing and skipped the preview. Local Genie retests in Mumbai and Hyderabad each previewed two units without placing an order. Forced-provider routing permits the order tools for this pattern. |
| 34–40 | Unattempted in the latest Gemini run because the spend cap was reached. The earlier complete model run and the latest deterministic MCP run passed all seven. They cover dessert budget, dairy and soy exclusions, quantity, Jain/gluten restrictions and an incompatible egg request. |

## Conversation history and MCP security

The desktop and mobile browser suites exercised new chat, renamed search results, resume across reload and a separate signed-in browser context, deletion and rejection of cross-account history requests. PostgreSQL tests covered duplicate turns and historical placement replay. Deleting the conversation left the existing order in place.

The official MCP SDK initialized the real local Streamable HTTP endpoint and discovered schemas for eight tools using both credential types. The customer-token flow covered shared cart updates in both directions, checkout, order history, tracking and cancellation. HTTP and database assertions covered invalid, expired, replaced and revoked credentials, account scope, browser session separation, hostile origins, malformed input and checkout races. The prior 27 HTTP checks were rerun with five additional token checks. The database retains only personal-token digests.

The local transport is stateless across requests. Public HTTPS hosting and an actual Claude cloud connection still need validation. The documented authenticated ChatGPT path requires OAuth. No OAuth server was added. A maintained provider, Twiggy account mapping and public HTTPS test deployment are prerequisites for that work. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [ChatGPT custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)

## Local verification and deployment requirements

Lint, TypeScript, 31 Vitest checks, eight browser checks (two duplicate mobile protocol checks skipped), the production build, dependency audit and secret scan passed locally. A local production-mode smoke check verified the evaluator is disabled without a secret and separate MCP connections share the persisted web cart. Headed Chrome verified the current Genie history and Connected assistants screens with no hydration or page errors. Screenshots, assertion output, live lookup evidence and the deterministic report are under ignored `tmp/final-refine/`. The earlier Gemini checkpoint remains under ignored `tmp/final-qa/`.

The migration is applied on the local PostgreSQL database. The app remains at [127.0.0.1:3000](http://127.0.0.1:3000). For deployment, provision the intended database, apply migrations, set the canonical HTTPS `APP_ORIGIN` and configure server-only credentials. Confirm redistribution rights for the supplied dataset before publication. Verify Claude on the public endpoint with a dedicated account. Approve additional provider spend before resuming the Gemini checkpoint beyond its current cap.
