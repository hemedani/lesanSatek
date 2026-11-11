# Correspondence Domain — E2E HTTP Samples

This document describes [`http/_tests__/10-correspondence.json`](../_tests__/10-correspondence.json), a manual sample collection for the office-automation / correspondence domain. There is no local runner in the repository: start the dev server (`deno task bc-dev`), open `/playground`, and either paste the file into the collection runner or execute the entries one by one.

The samples are ordered and use captures from earlier entries and earlier sample files. They are documentation/fixtures only — they are not part of the automated `tests/` suite.

## Domain overview

The correspondence domain models official letters and documents moving through an organization: incoming, outgoing, and internal. It covers registration and numbering, routing/referral, signatures, templates, categories, automation rules, links to other domain entities, notifications, inbox/outbox, reply threads, timelines, and dashboard statistics.

### Models (9)

| Model | Key fields | Key relations |
|-------|------------|---------------|
| **Correspondence** | `number`, `referenceNumber`, `direction`, `type`, `status`, `priority`, `confidentiality`, `subject`, `summary`, `content`, `language`, `keywords`, embedded `sender`/`recipients`, `registeredAt`, `sentAt`, `receivedAt`, `dueDate`, `completedAt`, `archivedAt`, `threadKey`, `ai`, `history`, `lastActionAt` | `organization`, `createdBy`, `senderUnit`, `ownerUnit`, `assignedTo`, `category`, `template`, `replyTo`/`replies`, `attachments`, `tags`, `readByUsers`, `readByUnits`, plus auto-generated `routings`, `signatures`, `links`, `notifications` |
| **CorrespondenceRouting** | `action`, `status`, `sequence`, `instruction`, `dueDate`, `isUrgent`, `isBlocking`, `readAt`, `decidedAt`, `completedAt`, `comment` | `correspondence`, `fromUnit`/`fromUser`, `toUnit`/`toUser`, `parentRouting`/`childRoutings`, `attachments` |
| **CorrespondenceSignature** | `role`, `status`, `order`, `comment`, `signedAt`, `signatureHash` | `correspondence`, `user`, `unit` |
| **CorrespondenceTemplate** | `name`, `enName`, `description`, `subjectTemplate`, `bodyTemplate`, `direction`, `type`, `defaultPriority`, `defaultConfidentiality`, `variables[]`, `isActive`, `version` | `organization`, `createdBy`, `category` |
| **CorrespondenceCategory** | `name`, `enName`, `description`, `keywords`, `defaultPriority`, `defaultConfidentiality`, `isActive` | `organization`, `createdBy`, `parentCategory`/`subCategories`, `defaultAssigneeUnit` |
| **CorrespondenceRule** | `name`, `description`, `isActive`, `priority`, `trigger`, `conditions[]`, `actions[]`, `stopOnMatch` | `organization`, `createdBy`, `category` |
| **CorrespondenceLink** | `entityType`, `entityId`, `relation`, `autoCreated`, `note`, `snapshot` | `correspondence`, `createdBy` |
| **CorrespondenceNotification** | `channel`, `status`, `title`, `body`, `payload`, `dedupeKey`, `readAt`, `sentAt`, `error` | `user`, `correspondence`, `routing` |
| **CorrespondenceSequence** | `key`, `prefix`, `year`, `current`, `padding` | `organization` |

The `ai` field is reserved in the schema; this branch wires the AI provider/classification plumbing but does not persist enrichment into `ai`.

### Enumerations used by the samples

- `direction`: `incoming` | `outgoing` | `internal`
- `type`: `letter` | `memorandum` | `directive` | `circular` | `report` | `request` | `complaint` | `notification` | `other`
- `status`: `Draft` | `Registered` | `InProgress` | `PendingSignature` | `Approved` | `Sent` | `Received` | `Replied` | `Completed` | `Rejected` | `Archived` | `Cancelled`
- `priority`: `Low` | `Normal` | `High` | `Urgent`
- `confidentiality`: `Public` | `Internal` | `Confidential` | `Secret`
- routing `action`: `refer` | `cc` | `review` | `approve` | `sign` | `reply` | `resolve` | `complete` | `return`
- routing `status`: `pending` | `in_progress` | `done` | `rejected` | `cancelled` | `overdue`
- signature `role`: `author` | `reviewer` | `approver` | `signer` | `witness`
- signature `status`: `pending` | `signed` | `rejected`
- rule `trigger`: `on_create` | `on_register` | `on_receive` | `on_refer` | `on_status_change` | `on_event` | `scheduled`

## Lifecycle

```
Draft ──register──► Registered ──refer──► InProgress ──signature add──► PendingSignature
                        │                     │                              │
                        │                     └────── signature add ──────────┘
                        │                                                    │
                        │                                                all signed
                        │                                                    ▼
                        │                                                Approved
                        │                                                    │
                        │                                    outgoing: send ──┘
                        │                                                    ▼
                        │                                                  Sent ──archive──► Archived
                        │
                        │  incoming: receive
                        └──────────────────► Received
                                                  │
                                                  │ reply → new outgoing Draft
                                                  │   send it
                                                  ▼
                                              Replied

InProgress / Approved / Sent / Received / Replied ──complete──► Completed ──archive──► Archived
Registered / Sent / Received / Replied / Rejected ──archive──► Archived
Draft / Registered / InProgress / PendingSignature / Approved / Rejected
        └── cancel ──► Cancelled ──archive──► Archived
```

Direction rules:

- `outgoing` can enter `Sent` only from `Approved`; `send` rejects every non-`outgoing` document, so `internal` documents (including internal replies) are never sendable.
- `incoming` may move `Registered → Received` directly, or `InProgress → Received` after referral.
- `refer` only moves `Registered → InProgress`; referring a `Received` document leaves its status unchanged.
- `internal` never enters `Sent`.
- `replyDirectionFor` maps the original direction as `incoming → outgoing`, `outgoing → internal`, `internal → internal`; a reply is always a new `Draft`.
- A reply to an `incoming` original creates an outgoing `Draft`; sending that reply is the only path that moves the original to `Replied` (valid while the original is `InProgress` or `Received`). Merely creating the draft leaves the original unchanged.
- A reply to an `outgoing` or `internal` original creates an `internal` draft that cannot be sent; the original stays unchanged.
- `Sent` may move directly to `Archived`.
- `Archived` is terminal and read-only (no further lifecycle writes, links, or replies).
- `Cancelled` permits only `archive`, moving to `Archived`.

## Sample walkthrough

| # | Entry id | Action | What it does | Captures |
|---|----------|--------|--------------|----------|
| 1 | `corr-add-outgoing` | `correspondence.add` | Creates an outgoing `Draft` letter in `{orgId}`, owned by `{unitId}`. | `correspondenceId` |
| 2 | `corr-register` | `correspondence.register` | Allocates the organization/direction sequence number and moves to `Registered`. | `number` |
| 3 | `corr-refer` | `correspondence.refer` | Routes to `{warehouseUnitId}` / `{userId}` with `action: approve`. The sample uses `isBlocking: false` so the document can continue through signature and send. Set `isBlocking: true` when the routing must gate completion. | `routingId` |
| 4 | `corr-routing-decide` | `correspondenceRouting.decide` | Approves the routing (`decision: approve`). Non-blocking approval does not auto-complete the letter. | `routingStatus` |
| 5 | `corr-signature-add` | `correspondenceSignature.add` | Adds an ordered `approver` signature; this moves the letter to `PendingSignature`. | `signatureId` |
| 6 | `corr-signature-sign` | `correspondenceSignature.sign` | Signs the row. When every signature is signed the letter becomes `Approved`. | `signatureStatus` |
| 7 | `corr-send` | `correspondence.send` | Dispatches the approved outgoing letter (`Approved → Sent`). | — |
| 8 | `corr-add-incoming` | `correspondence.add` | Creates a second, incoming `Draft` with an external sender snapshot. For external mail, omit `senderUnitId` (use a mailroom unit only when documents are physically received there). | `incomingId` |
| 9 | `corr-register-incoming` | `correspondence.register` | Registers the incoming letter. | `incomingNumber` |
| 10 | `corr-receive` | `correspondence.receive` | Acknowledges the incoming letter (`Registered → Received`). | — |
| 11 | `corr-reply` | `correspondence.reply` | Creates an outgoing reply draft linked through `replyTo`/`threadKey`. | `replyId` |
| 12 | `corr-archive` | `correspondence.archive` | Archives the sent outgoing letter (`Sent → Archived`). | — |
| 13 | `corr-get-inbox` | `correspondence.getInbox` | Returns the actor's scoped inbox (`filter: all`). | — |
| 14 | `corr-get-stats` | `correspondence.getStats` | Returns dashboard metrics for `{orgId}` and a date range. | — |
| 15 | `corr-run-automation` | `correspondence.runAutomation` | Runs due/overdue/scheduled automation for `{orgId}` (`dueSoonDays: 3`). | — |
| 16 | `corr-rule-add` | `correspondenceRule.add` | Adds an `on_create` rule that raises priority for incoming correspondence. | `ruleId` |
| 17 | `corr-notification-gets` | `correspondenceNotification.gets` | Lists the actor's unread notifications for the outgoing letter. | `notificationId` |
| 18 | `corr-notification-mark-read` | `correspondenceNotification.markRead` | Marks that notification read (`status: read`, `readAt`). | — |
| 19 | `corr-link-entity` | `correspondence.linkEntity` | Links the incoming letter to a `unit` entity. Change `entityType`/`entityId` to link a PR, tender, budget line, payment order, etc. | `linkId` |
| 20 | `corr-get-timeline` | `correspondence.getTimeline` | Returns correspondence, history, routings, signatures, links, and notifications. | — |
| 21 | `corr-get-thread` | `correspondence.getThread` | Returns the ordered reply chain for the incoming letter. | — |

## Prerequisites and placeholders

Run the earlier sample files first, or provide equivalent values:

- `{token}` — JWT from `user.login` (`00-init.json`).
- `{userId}` — the bootstrap user `_id` from login (`userId` capture); `{ghostId}` is the same user from `registerUser`.
- `{orgId}` — organization from `01-org-setup.json`.
- `{unitId}`, `{warehouseUnitId}`, `{financeUnitId}` — units from `01-org-setup.json`; any unit belonging to `{orgId}` works for the routing target.

### `activeRoleId`

Every entry uses `"activeRoleId": ""` as a placeholder, matching the other `_tests__` files. Before executing, replace it with a real `roleId` captured from `login` (`user.roles[].roleId`). Choose a role that satisfies the action gates:

- **Manager / Admin** — bypass scope and feature checks; best choice for running the whole file.
- **OrgHead** — organization-scoped; must act inside `{orgId}`.
- **UnitHead** — unit-scoped (unit plus descendants); the target unit must be in the role scope.
- **Employee** — feature-gated (for example `canManageCorrespondence`, `canDispatchCorrespondence`, `canArchiveCorrespondence`) and participant-scoped.
- **Ordinary** — read plus author/assigned actions only; not enough for `register`, `send`, `runAutomation`, `getStats`, or rules.

Write actions load the target document and check the organization/unit/participant scope from the database; a payload-supplied organization or unit id never widens access.

## Automation, notifications, AI, and scheduler

- **Rules** (`correspondenceRule`) are sorted by ascending `priority` and filtered by organization and `isActive`. Conditions are ANDed; actions run in order; `stopOnMatch` stops after the first fully applied rule. Rule failures are recorded in history and never break create/register.
- **Notifications** — in-app rows are the source of truth and are always persisted. `email`/`sms` adapters default to no-op; `dispatch` records `sent`/`failed` plus `error`. `dedupeKey` makes due/overdue reminders idempotent.
- **AI** — the default provider is rule-based and local. Setting `CORRESPONDENCE_AI_PROVIDER=remote` uses `CORRESPONDENCE_AI_URL`/`_API_KEY`/`_MODEL`. Remote AI refuses `Secret` content; with the remote provider, `classify` returns an empty result for `Secret` (`confidence: 0`, `applied: false`) instead of falling back to rule-based classification.
- **Scheduler** — inactive by default. `CORRESPONDENCE_SCHEDULER=true` starts an interval sweep (`CORRESPONDENCE_SCHEDULER_INTERVAL_MS`, default `300000`) that marks overdue routings, sends reminders, and evaluates `scheduled` rules. `runAutomation` runs the same sweep on demand for one organization.
- **Event hooks** — existing procurement/finance actions call event hooks when `CORRESPONDENCE_EVENTS_ENABLED` is not `false`; only active `on_event` rules create correspondence, and failures are swallowed.

## Confidentiality

Applied on top of read/write scope:

- **Public / Internal** — visible to anyone within the normal read scope.
- **Confidential** — participants (sender/recipient/assignee/owner unit), the owner unit head, the organization head, and Manager/Admin.
- **Secret** — named sender/recipient users, the organization head, and Manager/Admin only. A UnitHead sees a Secret letter only when explicitly a named participant. Notifications do not fan out Secret letters to unit heads and external email/SMS dispatch is marked failed. Remote AI never processes Secret content.

## Environment variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `CORRESPONDENCE_AI_PROVIDER` | `rule-based` | `rule-based` or `remote`. |
| `CORRESPONDENCE_AI_URL` | — | Remote AI endpoint. |
| `CORRESPONDENCE_AI_API_KEY` | — | Remote AI API key. |
| `CORRESPONDENCE_AI_MODEL` | — | Remote AI model name. |
| `CORRESPONDENCE_EVENTS_ENABLED` | `true` | Enables event hooks from existing domains (`false` disables). |
| `CORRESPONDENCE_SCHEDULER` | `false` | Starts the interval scheduler at boot (`true`). |
| `CORRESPONDENCE_SCHEDULER_INTERVAL_MS` | `300000` | Scheduler interval in milliseconds. |
| `CORRESPONDENCE_NOTIFICATION_RETENTION_DAYS` | unset | When set to a positive number, creates a TTL index that expires notifications after that many days. |
