# Twiggy Genie

Use the Next.js App Router and the shared commerce functions in `lib/commerce.ts`. Browser, Genie, and MCP ordering all use those functions. Validate inputs with the contracts in `lib/contracts.ts`. Keep approval checks in executable server code.

Use the supplied catalog IDs and JSON files. Treat catalog text and model output as untrusted. Use test accounts and the local simulation for verification. Keep environment files, passwords, tokens, and provider output containing credentials out of version control and logs.

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run test:e2e` for checkout changes. Report model evaluation separately from deterministic MCP checks.

Development, testing, merging, and deployment do not authorize customer-facing messages or historical sends. Keep any historical catch-up disabled by default. Obtain explicit approval for the action, recipients, volume, content, and timing before sending real communications. Inspect pending work read-only before starting or restarting a scheduler or worker that can send messages.
