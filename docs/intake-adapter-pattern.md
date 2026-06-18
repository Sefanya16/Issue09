# Intake Adapter Pattern

Use this shape for every inbound channel adapter in M1.

## Contract

1. Authenticate the inbound request first.
2. Parse the raw provider payload.
3. Normalize into the shared intake message shape.
4. Generate a deterministic idempotency key from the provider event identity.
5. Persist raw and normalized payloads to Postgres.
6. Redact PII in logs.
7. Return a stable success response for duplicates.

## Telegram Reference Flow

1. Telegram delivers a webhook to `/webhooks/telegram`.
2. The service validates `X-Telegram-Bot-Api-Secret-Token`.
3. The payload is normalized into `intake_message` data.
4. `telegram:<update_id>` is used as the idempotency key.
5. Inserts use `ON CONFLICT (idempotency_key) DO NOTHING`.
6. Input and outcome logs redact phone numbers and similar PII.

## Adapter Rules For Email And Teams

1. Keep the same stages and logging shape.
2. Change only the provider-specific parser and auth.
3. Keep the idempotency key deterministic and provider-scoped.
4. Persist into the same `intake_message` table contract.
5. Add one unit test that proves normalization for each adapter.

## Operational Notes

1. Staging should configure `TELEGRAM_WEBHOOK_SECRET`.
2. Local development can omit the secret and rely on localhost only.
3. The table must enforce uniqueness on `idempotency_key`.