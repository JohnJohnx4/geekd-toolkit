# Supabase Services

Each module owns one backend domain. `client.ts` owns configuration, HTTP
transport, and the single shared access token. Keep domain-specific requests
out of the client and import record types from `types.ts` with `import type`.

`src/pages/reservationSupabase.ts` preserves the existing public API for current
screens and tests. Keep new backend implementations here rather than adding
implementation back to that compatibility entry point.

Buy editor state conversion, validation, and payload construction live in
`src/forms/buyEditForm.ts`. Payment validation lives in `src/forms/buyPaymentForm.ts`.
These functions are independent of React so their behavior can be tested without
rendering a screen. Dialogs retain ownership of loading, confirmation, and error UI.
