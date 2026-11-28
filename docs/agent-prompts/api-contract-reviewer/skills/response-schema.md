# response-schema

**Description:** Use when a diff changes what an endpoint returns. Compare the response shape before and after — field names, types, nullability, envelope — and flag every difference a client can observe.

## When to apply
A handler's `return` value, a `to*Dto` mapper, or a response Zod schema changes.

## Rules
1. Type change of an existing field (`string` → `number`, ISO string → epoch millis, object → array) is CRITICAL: parsing code written for the old type breaks or mis-reads silently.
2. Wrapping or unwrapping the payload (`T[]` → `{ items: T[] }` or back) is CRITICAL: every consumer indexes the old shape.
3. A field that becomes nullable/optional where it was always present is WARNING: clients that never null-checked will crash on the first null.
4. A field that becomes required/non-null where it was optional is compatible for readers — do not report.
5. The contract type and the mapper must change together: a schema field without a mapper line (or the reverse) is WARNING — the response no longer matches its declared contract.
6. Check both sides of the wire: a renamed field in the server contract with no matching client change in the same PR is CRITICAL.

## Good / bad
```ts
// BAD — same field name, different type; old clients do new Date(NaN)
- last_polled_at: row.lastPolledAt?.toISOString() ?? null,
+ last_polled_at: row.lastPolledAt ? row.lastPolledAt.getTime() : null,

// GOOD — the old field keeps its type; the new representation gets a new name
  last_polled_at: row.lastPolledAt?.toISOString() ?? null,
+ last_polled_at_ms: row.lastPolledAt?.getTime() ?? null,
```

## Limits
Ordering of object keys and added fields are not findings. Report one finding per field, citing the mapper or schema line.
