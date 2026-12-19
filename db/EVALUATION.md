# Database Architecture Evaluation: PostgreSQL vs. Firestore for enmmoe

## Recommendation: **PostgreSQL (Cloud SQL / Managed Postgres) + Redis (ephemeral state)**

| Requirement | PostgreSQL (Cloud SQL) | Cloud Firestore | Fit for enmmoe |
|---|---|---|---|
| **Users, profiles & credentials** | Strict `UNIQUE` constraints on `username`/`email`, relational foreign keys, atomic transactions. | Requires separate lookup collections or extra transactions to guarantee uniqueness. | PostgreSQL wins |
| **Subscriptions & likes** | Composite PK `(follower_id, creator_id)` and `(user_id, post_id)` prevent duplicate rows and enable exact SQL `COUNT(*)` reconciliation. | Easy to double-count or drift under concurrent writes without distributed counters. | PostgreSQL wins |
| **Conversations & DM membership** | Indexed `conversation_members` join table enforces membership checks (`INNER JOIN`) and multi-user group queries efficiently. | `array-contains` works for simple queries, harder for complex filtering (requests vs spam vs muted vs unread). | PostgreSQL wins |
| **Messages, reactions & read receipts** | Fast keyset pagination (`conversation_id, created_at DESC`), relational `message_reactions` PK, atomic seen-state updates respecting privacy rules. | Read costs scale per message read; complex privacy filters require duplicated fields. | PostgreSQL wins |
| **Stories & highlights** | Clean expiry indexing (`expires_at`), relational `story_views`, highlight join rows, automatic archival queries. | Works well, though view analytics cost more reads at scale. | PostgreSQL wins |
| **Reading & mutual chat streaks** | Row-level locking (`SELECT ... FOR UPDATE`) prevents race conditions on daily streak increments & 30-day grace restore cooldowns. | Needs Firestore transactions on contested docs. | PostgreSQL wins |
| **Reports & moderation audit logs** | Strong relational integrity, immutable audit trail, easy admin filtering & CSV export. | Possible, weaker ad-hoc query support. | PostgreSQL wins |
| **Presence, typing & rate limits** | Not ideal for high-churn ephemeral events. | Not ideal (write cost). | **Redis** (separate ephemeral layer) |
| **Cost & portability** | Predictable instance sizing, open SQL standard, zero vendor lock-in. | Pay-per-read/write can spike with feed & DM refreshes. | PostgreSQL wins |

## Why This Hybrid Is Best
1. **PostgreSQL** holds all durable, relational, privacy-sensitive, and monetized data with strict constraints and ACID transactions.
2. **Redis** (optional in single-instance dev, required for multi-instance production) handles sliding-window rate limits, WebSocket pub/sub across replicas, and short-lived presence/typing keys.
3. **Object Storage (GCS / Cloudflare R2 / S3) + CDN** stores avatars, story media, webtoon panels, and private DM attachments (never inline base64 inside database rows).

> **Note**: Production writes are **NOT** switched to PostgreSQL automatically in this repository. `.data/social-db.json` remains intact for local development/preview until `DATABASE_URL` is provisioned and the cutover checklist in `db/RUNBOOK.md` is approved.
