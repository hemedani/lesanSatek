# LesanSatek Backend - Deno Application

## Project Overview

LesanSatek backend is a Deno + Lesan application for an organizational process management and warehouse/inventory management system. The system handles organizational hierarchies, process workflows, and a complete warehouse domain with product classification hierarchy (WareType → WareClass → WareGroup → WareModel → Ware), manufacturer management, store/seller management, and inventory (Stuff) tracking.

### Architecture

- **Backend Framework**: Lesan (MongoDB-based ODM/ORM framework for Deno)
- **Runtime**: Deno
- **Database**: MongoDB
- **File Storage**: Static file uploads managed through the backend
- **API**: REST/GraphQL API with automatic playground generation
- **Authentication**: JWT-based with multi-role support (implemented via djwt library; token in request header; each request includes `activeRoleId` in body)

### Core Technologies

- **Backend Runtime**: Deno
- **Framework**: Lesan (`jsr:@hemedani/lesan@^0.2.3`, currently resolving to **0.2.4**)
- **Database**: MongoDB
- **Authentication**: djwt library
- **Containerization**: Docker

## Key Features

### Backend (Lesan Framework)
- Schema-based data modeling with validation
- Automatic API generation with playground interface
- MongoDB ODM with relationship management
- CORS support for frontend integration
- File upload functionality with static file serving
- Type generation for frontend integration

### Data Models

The backend defines models across five domains: Organizational, Procurement/Purchasing, Warehouse/Inventory, Budget/Finance, and Correspondence.

#### Organizational Management Domain
- **User** - User authentication and authorization (first_name, last_name, gender, birth_date, mobile, email, password, is_verified, isGhost, roles: [{roleId, name: Manager|Admin|OrgHead|UnitHead|Employee|Ordinary, scopeType?: organization|unit, scopeId?: objectId}], position, isActive, features, allowWareTypeIds, allowWareClassIds, allowWareGroupIds, allowWareModelIds). Relations: avatar, organizations (multiple), units. *Employee was merged into User. Level was replaced by multi-role `roles` array.* Custom actions: addOrRemoveRoles (single source of truth for role + unit/org membership + head assignment).
- **File** - File upload management (name, mimeType, size, type: image/video/docs/other, alt_text)
- **Tag** - Metadata categorization (name, description, color, icon)
- **Organization** - Organizations that own purchasing processes (name, enName, description, isActive)
- **Unit** - Hierarchical units/subunits in a tree (name, enName, description, isActive, organization denormalized on all units, parentUnit for nesting, head as User, features, allowWareTypeIds, allowWareClassIds, allowWareGroupIds, allowWareModelIds). Unit has a `type` enum (General|Warehouse|Logistics|Production|Administration|Finance|Expert) and optional attribute fields (address, phone, email, warehouseCapacity, hasColdStorage, fleetSize, serviceRadius). *Department was eliminated.*
- **Process** - Process builder workflow definitions (name, description, status: Draft|Active|Archived, version, isActive). Scoping relations: unit, wareType, wareClass, wareGroup, wareModel, ware (all optional — unscoped process is org-wide). Custom actions: activateProcess, duplicateProcess.
- **ProcessStep** - Individual steps within a process (name, description, stepType: Approval|Review|Notification|Action|Delivery|Receipt|Payment, order, required, groupsOperator: AND|OR, assigneeGroups: embedded array of {operator, unitIds}). *ProcessStepAssigneeGroup was eliminated — assignee groups are now embedded directly in ProcessStep.*

#### Procurement & Purchasing Domain
- **StepApproval** - Per-unit per-step approval decisions (status: pending|approved|rejected, comment, decidedAt). Relations: purchasingRequest, processStep, unit, decidedBy. Gets filterable by status (pending|approved|rejected). submitDecision validates unit head (unless Manager/Admin).
- **PurchasingRequest** - Actual purchasing requests flowing through processes (title, description, quantity, status: Draft|Pending|InProgress|Approved|Rejected|Completed|Cancelled, currentStep, history: embedded array with nested performed{by,name,at,role} + optional unit + details). Feature-gated actions: add (creates Draft, requires canRegisterPurchaseRequest feature for non-Manager/Admin), submit (Draft→Pending, requires canSubmitPurchaseRequest feature for non-Manager/Admin, auto-resolves process via resolveProcessForPR). Custom actions: getHistory, assignStore, warehouseCheck, checkStoreAvailability. Relations: wareModel (WareModel), process (optional — null for Draft), requester, requestingUnit, attachments, goodsReceipts, paymentOrders, budgetLine.
- **PurchaseOrderItem** - Line items on a purchase order (wareModelId, wareModelName, wareId?, wareName?, quantity, unitPrice?, totalPrice?, status: pending|assigned|ordered|received|cancelled). Relations: purchasingRequest, assignedFrom (store), assignedBy (user).
- **Tender** - RFP/RFQ for vendor selection (title, description, status: open|closed|awarded|cancelled, deadline). Custom actions: close, award. Relations: purchasingRequest, createdBy, assignedVendors (stores), offers (tenderOffers).
- **TenderOffer** - Vendor bid on a tender (price, deliveryTime, paymentTerms?, description?, status: submitted|accepted|rejected, submittedAt). Relations: tender, store.

#### Warehouse/Inventory Domain
- **State** - Geographic state/province (name, enName)
- **City** - Geographic city (name, enName, state relation)
- **Manufacturer** - Product manufacturer/producer (name, enName, country)
- **WareType** - Top-level ware classification (name, enName)
- **WareClass** - Second-level classification (name, enName, wareType relation)
- **WareGroup** - Third-level classification (name, enName, wareType relation, M:N with wareClasses)
- **WareModel** - Fourth-level specific model (name, enName, wareType, wareClass, wareGroup relations)
- **Ware** - Actual product (name, enName, brand, price, orderedNumber, irc, umdns, gtin, photoUrl, relations to manufacturer + all 4 hierarchy levels)
- **Stuff** - Store inventory (ware, store, inventoryNo, price, pricing mode, expiration, barcode, qrc, photoUrl, long payment pricing)
- **Store** - Seller entity (name, address, contact, logo, city, state, storeHead, wareTypes, status, score, bank info, certificate info, economicCode, postalCode, etc.)
- **Inventory** - Per-unit stock tracking (wareModelId, wareModelName, wareId?, wareName?, quantity, minQuantity?, maxQuantity?, batchNo?, expirationDate?, location?). Unique index on (unit, wareModelId). Relations: unit, warehouseUnit.
- **StockMovement** - Audit trail for every inventory change (wareModelId, wareModelName, quantity, balanceBefore, balanceAfter, reason: goods_receipt|goods_issue|transfer_in|transfer_out|consumption|adjustment|return|write_off, referenceType?, referenceId?). Relations: unit, createdBy. Read-only; created by system actions.
- **Consumption** - Goods usage tracking (wareModelId, wareModelName, wareId?, wareName?, quantity, consumedAt, reason?, consumedFor?, notes?). Custom action: add triggers inventoryManager.removeStock. Relations: unit, consumedBy, inventory.

#### Budget, Finance & Accounting Domain
- **FiscalYear** - Annual budget period (name, startDate, endDate, isActive, status: open|closed). Custom action: close.
- **BudgetLine** - Spending category (code, title, description, totalAllocated, totalEncumbered, totalSpent, remainingBudget, deductDirect). Relations: fiscalYear, organization, unit?, wareType?.
- **BudgetAllocation** - Funds assigned to a budget line (amount, description, allocatedAt). Custom action: add increments budgetLine.totalAllocated. Relations: budgetLine, allocatedBy.
- **BudgetEncumbrance** - Commitment tracking (amount, status: reserved|spent|released, referenceType, referenceId, description). Custom actions: add (reserves), release, convertToSpend. Relations: budgetLine, createdBy.
- **GoodsReceipt** - Incoming goods document (receiptNumber, description, receivedAt, status: pending|completed|partially_rejected, items: embedded array of {purchaseOrderItemId, wareModelId, quantityReceived/Accepted/Rejected, batchNo?, expirationDate?}). Custom action: add triggers inventory, PO status update, auto-payment, budget conversion. Relations: purchasingRequest, receivedBy, receivingUnit.
- **PaymentOrder** - Payment authorization (title, amount, description, status: draft|sent_to_finance|paid|cancelled, paidAt). Custom action: markPaid converts encumbrances to spent. Relations: purchasingRequest, issuedBy, approvedBy?, payTo (store), financialUnit.
- **Account** - Chart-of-accounts node (code, name, enName, accountType: asset|liability|equity|revenue|expense, normalBalance: debit|credit, systemKey: inventory|accountsPayable|cash|bank|cogs|operatingExpense|inventoryAdjustment|grni|accountsReceivable|revenue|equity|retainedEarnings, level, isPostable, isActive, isSystem). Custom action: seedDefaultChartOfAccounts. Relations: organization, parentAccount/subAccounts.
- **AccountingPeriod** - Posting window (code, name, startDate, endDate, status: open|closed|locked). Custom action: closePeriod refuses posting into closed periods. Removing a closed or locked period is refused. Periods within an organization may not overlap. Relations: organization, fiscalYear.
- **CostCenter** - Responsibility unit (code, name, description, type: cost|profit, isActive). A cost center that already has journal entries cannot be deleted. Relations: organization, unit, responsibleUser.
- **JournalEntry** - Double-entry header (entryNumber, entryDate, description, reference, sourceType, status, totalDebit, totalCredit, idempotencyKey). Custom actions: postManual (balanced debit/credit lines, refuses closed periods and unbalanced entries), getTrialBalance, getIncomeStatement, getGeneralLedger. Automatic entries are posted by goods receipts, consumption and payments and are idempotent per source. Read-only: no add/update/remove. Relations: organization, period, createdBy.
- **JournalEntryLine** - One side of an entry (lineNumber, description, debit, credit). Read-only (count, get, gets). Relations: journalEntry, account, costCenter, unit, store, period.

**Accounting acts:** `account`: add, get, gets, count, update, remove, seedDefaultChartOfAccounts · `accountingPeriod`: add, get, gets, count, update, remove, closePeriod · `costCenter`: add, get, gets, count, update, remove · `journalEntry`: get, gets, count, postManual, getTrialBalance, getIncomeStatement, getGeneralLedger · `journalEntryLine`: get, gets, count.

Unit features `canManageAccounting`, `canViewAccounting`, `canCloseAccountingPeriod` and `canPostManualJournalEntry` gate the accounting acts for non-Manager/Admin roles.

#### Correspondence Domain

Office automation for incoming/outgoing/internal documents: registration and numbering, routing and referral, signatures, templates and categories, rule-driven automation, entity links, notifications, inbox/outbox, threads, timeline, and dashboard statistics. Documents embed a `sender`/`recipients` snapshot and an append-only `history` while relations provide scoped navigation. The `ai` field is reserved; this branch wires classification/provider plumbing but does not persist enrichment into it.

- **Correspondence** - number, referenceNumber, direction (incoming|outgoing|internal), type (letter|memorandum|directive|circular|report|request|complaint|notification|other), status (Draft|Registered|InProgress|PendingSignature|Approved|Sent|Received|Replied|Completed|Rejected|Archived|Cancelled), priority (Low|Normal|High|Urgent), confidentiality (Public|Internal|Confidential|Secret), subject, summary, content, language, keywords, registeredAt/sentAt/receivedAt/dueDate/completedAt/archivedAt, threadKey, ai, history. Relations: organization, createdBy, senderUnit, ownerUnit, assignedTo, category, template, replyTo/replies, attachments, tags, readByUsers, readByUnits; auto-generated routings, signatures, links, notifications.
- **CorrespondenceRouting** - action (refer|cc|review|approve|sign|reply|resolve|complete|return), status (pending|in_progress|done|rejected|cancelled|overdue), sequence, instruction, dueDate, isUrgent, isBlocking, readAt/decidedAt/completedAt, comment. Relations: correspondence, fromUnit/fromUser, toUnit/toUser, parentRouting/childRoutings, attachments.
- **CorrespondenceSignature** - role (author|reviewer|approver|signer|witness), status (pending|signed|rejected), order, comment, signedAt, signatureHash. Relations: correspondence, user, unit.
- **CorrespondenceTemplate** - name, enName, description, subjectTemplate, bodyTemplate, direction, type, defaultPriority/defaultConfidentiality, variables[] (key/label/type/required/defaultValue/source), isActive, version. Relations: organization, createdBy, category.
- **CorrespondenceCategory** - name, enName, description, keywords, defaultPriority/defaultConfidentiality, isActive. Relations: organization, createdBy, parentCategory/subCategories, defaultAssigneeUnit.
- **CorrespondenceRule** - name, description, isActive, priority, trigger (on_create|on_register|on_receive|on_refer|on_status_change|on_event|scheduled), conditions[] (field/operator/value/valueType), actions[] (type/params), stopOnMatch. Relations: organization, createdBy, category.
- **CorrespondenceLink** - entityType, entityId, relation, autoCreated, note, snapshot. Relations: correspondence, createdBy.
- **CorrespondenceNotification** - channel (in_app|email|sms), status (pending|sent|read|failed), title, body, payload, dedupeKey, readAt/sentAt, error. Relations: user, correspondence, routing.
- **CorrespondenceSequence** - key, prefix, year, current, padding. Relations: organization. Unique index on (organization, key); backs human-readable numbers.

**Actions**

- `correspondence`: add, get, gets, update, updateRelations, remove, count, register, send, receive, refer, reply, assign, markRead, classify, suggestRouting, linkEntity, getLinkedContext, getInbox, getOutbox, getThread, getTimeline, getStats, complete, archive, cancel, bulkAction, createDraftPurchasingRequest, runAutomation.
- `correspondenceRouting`: add, get, gets, update, remove, count, markRead, decide, complete, getMyTasks.
- `correspondenceSignature`: add, get, gets, sign, reject, count.
- `correspondenceTemplate`: add, get, gets, update, updateRelations, remove, count, renderPreview, duplicate, activate.
- `correspondenceCategory`: add, get, gets, update, updateRelations, remove, count.
- `correspondenceRule`: add, get, gets, update, remove, count, test, activate.
- `correspondenceLink`: add, get, gets, remove, count.
- `correspondenceNotification`: get, gets, markRead, markAllRead, count, dispatch.

**Lifecycle:** `Draft → Registered → InProgress → PendingSignature → Approved`; `refer` only moves `Registered → InProgress`; outgoing `Approved → Sent` (only `outgoing` documents are sendable, so `internal` replies cannot be sent); incoming `Registered/InProgress → Received`; `replyDirectionFor` maps `incoming → outgoing`, `outgoing → internal`, `internal → internal`, so a reply to an `outgoing`/`internal` original is an `internal` draft that cannot be sent and leaves the original unchanged, while a reply to an `incoming` original is sendable and sending it moves the original to `Replied` (only then; drafting alone does not); `InProgress/Approved/Sent/Received/Replied → Completed → Archived`, and `Sent → Archived` is allowed directly. `Cancelled` is reachable only from `Draft`, `Registered`, `InProgress`, `PendingSignature`, `Approved`, or `Rejected`, and may only move to `Archived`. `Archived` is terminal and read-only.

**Automation, notifications, AI, scheduler:** rules are evaluated per trigger with ANDed conditions, ordered actions, and optional `stopOnMatch`; rule failures never break primary writes. In-app notifications are always persisted (email/SMS adapters may no-op) and `dedupeKey` keeps reminders idempotent. AI is rule-based by default; `remote` uses the configured endpoint. The optional scheduler sweeps organizations to mark overdue routings and run scheduled rules; `runAutomation` does the same for one organization. Existing domains emit event hooks that may create correspondence through active `on_event` rules.

**Authorization / confidentiality:** Manager/Admin bypass scope and feature checks. OrgHead is organization-scoped, UnitHead is unit-plus-descendants scoped, Employee is feature-gated (`canManageCorrespondence`, `canDispatchCorrespondence`, `canArchiveCorrespondence`, `canViewCorrespondenceReports`, `canUseCorrespondenceAI`, etc.) and participant-scoped, and Ordinary is limited to read plus author/assigned actions. Every write loads the target and compares organization/ownerUnit/senderUnit/createdBy/assignedTo; payload scopes are never trusted. `Confidential` is limited to participants, owner unit head, org head, and Manager/Admin. `Secret` is limited to named sender/recipient users, org head, and Manager/Admin; notifications do not fan out Secret letters to unit heads, external dispatch fails, and remote AI refuses Secret content (`classify` returns an empty result with `confidence: 0`, `applied: false`).

| Variable | Default | Purpose |
|----------|---------|---------|
| `CORRESPONDENCE_AI_PROVIDER` | `rule-based` | `rule-based` or `remote`. |
| `CORRESPONDENCE_AI_URL` | — | Remote AI endpoint. |
| `CORRESPONDENCE_AI_API_KEY` | — | Remote AI API key. |
| `CORRESPONDENCE_AI_MODEL` | — | Remote AI model name. |
| `CORRESPONDENCE_EVENTS_ENABLED` | `true` | Enables event hooks from existing domains. |
| `CORRESPONDENCE_SCHEDULER` | `false` | Starts the interval scheduler at boot. |
| `CORRESPONDENCE_SCHEDULER_INTERVAL_MS` | `300000` | Scheduler interval in milliseconds. |
| `CORRESPONDENCE_NOTIFICATION_RETENTION_DAYS` | unset | Positive value creates a TTL index for notifications. |

### Organization Hierarchy

The system implements a 2-level hierarchical structure (Department was eliminated):

```
Organization
  └── Unit (top-level, has organizationId)
        └── Unit (child, linked via parentUnit)
              └── Unit (sub-child, tree continues)
```

Key points:
- **Unit** has an `organization` relation (denormalized on all units for query efficiency - set on every unit, not just top-level)
- **Unit** supports `parentUnit`/`subUnits` for infinite nesting/tree structure
- **User** is linked to org via `organizations` relation (multiple, was single) and to units via `units` relation
- **User** has `position` and `isActive` fields (migrated from the eliminated Employee model)
- **Unit.head** is a User (was Employee before the merge)
- **User has a `roles` array**: Each role has `{ roleId, name, scopeType?, scopeId? }`. Roles: Manager, Admin, OrgHead, UnitHead, Employee, Ordinary. `isGhost` boolean for the bootstrap user (replaces former "Ghost" level).

### Process Builder System with OR/AND Logic

The system provides a flexible workflow engine with unit-based assignment and OR/AND logic:

1. **Process** defines a purchasing workflow (Draft → Active → Archived).
2. **ProcessStep** defines individual steps (Approval/Review/Notification/Action/Delivery/Receipt/Payment) with ordering.
3. **Assignee groups** are embedded in ProcessStep as `assigneeGroups: array({ operator, unitIds })`. Steps have a `groupsOperator` (AND/OR) that defines how groups combine. *Standalone ProcessStepAssigneeGroup model was eliminated.*
4. **StepApproval** tracks per-unit, per-step decisions (approved/rejected/pending) on each PurchasingRequest.
5. **PurchasingRequest** flows through a process, tracking `currentStep` and status via StepApprovals.

**OR/AND configuration examples:**

| Requirement | Configuration |
|------------|---------------|
| Unit A must approve | `groupsOperator: "AND"`, one group with `{ operator: "AND", units: [A] }` |
| U1 OR U2 must approve | `groupsOperator: "AND"`, one group with `{ operator: "OR", units: [U1, U2] }` |
| U1 AND U2 must approve | `groupsOperator: "AND"`, one group with `{ operator: "AND", units: [U1, U2] }` |
| (U1 AND U2) OR (U3 AND U4) | `groupsOperator: "OR"`, two groups with `{ operator: "AND" }` each |

**Step evaluation utility:** `utils/stepEvaluator.ts` contains `evaluateStepStatus()` which computes a step's overall status from individual unit approvals + the OR/AND group configuration.

### Automated Process Lifecycle

The process lifecycle is automated with guardrails at each transition:

```
Draft  ──►  activateProcess()  ──►  Active  ──►  update(status: "Archived")  ──►  Archived
```

**`activateProcess` (custom action):** Validates before activating:
1. At least one ProcessStep exists
2. Step `order` values are consecutive (1, 2, 3, ...N) with no gaps or duplicates
3. All `unitIds` in step assigneeGroups reference valid Unit documents
4. On success: sets `status: "Active"`, `isActive: true`, auto-increments `version`
5. Rejects if already Active

**`duplicateProcess` (custom action):** Clones a process and all its steps:
1. Fetches source process and all its ProcessSteps (with assigneeGroups)
2. Creates new Process (Draft, version 1, isActive: false) with same organization
3. Copies all steps with identical properties
4. Default name: `"{source name} (Copy)"`, custom name optionally passed

**Archive guard (in process.update):** Prevents archiving a process when any PurchasingRequest has status `["Pending", "InProgress", "Approved"]` for that process. Returns error with active request count.

### Process Scoping & Auto-Resolve

Processes can be scoped to a unit or warehouse hierarchy level (all optional single relations). An unscoped process is org-wide.

**Priority resolution chain** (first match wins, used by `resolveProcessForPR()`):
1. Unit-scoped process (`process.unit._id === requestingUnitId`)
2. Ware-scoped process
3. WareModel-scoped process
4. WareGroup-scoped process
5. WareClass-scoped process
6. WareType-scoped process
7. Org-wide general process (no scope fields)

**`checkWareModelAccess.ts`** — Utility checking if a user/unit can access a ware model based on `allowWareTypeIds`, `allowWareClassIds`, `allowWareGroupIds`, `allowWareModelIds` fields on User and Unit. If all fields empty, access is granted (no restriction).

### Automated Purchase Lifecycle (Procure-to-Pay)

The complete purchase-to-payment flow is automated:

```
PR Draft ──► submit() ──► Pending ──► submitDecision() (per step) ──► InProgress/Approved
      │                                                                    │
      │  ┌── Path A (Direct Store Assignment)                              │
      ├──► checkStoreAvailability() ──► assignStore(assignedFromId)        │
      │  └── creates PurchaseOrderItem (auto-price from Stuff)             │
      │                                                                    │
      │  ┌── Path B (Auction/Tender)                                       │
      ├──► tender.add() ──► close() ──► award(winningOfferId)              │
      │  └── creates PurchaseOrderItem (price from offer, links tenderOffer)│
      │                                                                    │
      └────────────────────────────────────────────────────────────────────┘
                           │
                           ▼
                    goodsReceipt.add()
                    │  ├──► inventoryManager.addStock()
                    │  ├──► update PO item status → "received"
                    │  ├──► auto-advance workflow (Receipt/Delivery steps)
                    │  ├──► auto-create draft PaymentOrder
                    │  └──► auto-convert budget encumbrance → spent
                    │
                    ▼
              paymentOrder.markPaid()
                    │  └──► convert remaining encumbrance → spent
                    │
                    ▼
                 Completed
```

**`purchasingRequest.submit`:** Transitions Draft→Pending. Auto-resolves the active process via `resolveProcessForPR()` (scoped by unit/wareModel hierarchy). Sets `process` relation, creates StepApproval(status:pending) for each unit in the first step's assigneeGroups, sets `currentStep=0`. Pushes "submitted" history entry.

**`stepApproval.submitDecision`:** Processes a unit's decision (approved/rejected):
1. Validates request is Pending/InProgress, step matches currentStep, unit is in step's assigneeGroups
2. Upserts StepApproval record (insert or update + set decidedBy via addRelation)
3. Fetches all approvals for current step, runs `evaluateStepStatus()`
4. On **approved**: auto-advances `currentStep` (creates pending approvals for next step) or marks request **Completed** if last step
5. On **rejected**: marks request **Rejected**
6. Pushes "step_approved" / "step_rejected" history entries with nested performed + unit objects

**`purchasingRequest.assignStore` (Path A):** Creates a PurchaseOrderItem from the PR's `wareModel` + `quantity`. When `assignedFromId` (Store) is provided, auto-looks up `Stuff.price` (absolute or percentage-based) for that store + wareModel and uses it as `unitPrice`. Requires `canAssignItemsToOrder` feature. Pushes "item_assigned" history entry.

**`purchasingRequest.checkStoreAvailability`:** Queries `Stuff` records for the PR's `wareModel`. Returns all stores carrying the item with their effective pricing (computed from absolute price or percentage markup). Optionally filter by `storeId`.

**`purchasingRequest.updateRelations` (tender support):** Now accepts `tenderId` to link/unlink a tender to the PR via Lesan relations (`replace: true`).

**`tender.close` → `tender.award` (Path B):** On award, winning offer is accepted, all others rejected. A single PurchaseOrderItem is created from the PR's `wareModel` + `quantity`, using `winningOffer.price` as `unitPrice`. The PO item is linked back to the winning `tenderOffer` via Lesan relation for audit trail. Pushes "item_assigned" history entry.

**`goodsReceipt.add`:** Comprehensive auto-flow:
1. Creates GoodsReceipt document
2. For each accepted item: calls `inventoryManager.addStock()` to update inventory
3. Updates PO item status to "received"
4. Collects pricing from PO items to calculate order total
5. Auto-advances workflow if current step type is "Receipt" or "Delivery" (creates auto-approved StepApproval, evaluates step status)
6. Auto-creates draft PaymentOrder from order total
7. Auto-converts budget encumbrance to spent (supports partial conversion prorated from receipt amount)
8. Pushes "goods_received" history entry with nested performed + unit objects

**`paymentOrder.markPaid`:** Sets status to "paid", records paidAt. Finds all reserved budget encumbrances linked to the same purchasingRequest and converts them to spent (decrements totalEncumbered, increments totalSpent on the budgetLine).

### History Structure

Every PurchasingRequest history entry uses nested objects instead of flat fields:

```typescript
{
  action: "submitted" | "step_approved" | "step_rejected" | "item_assigned" | "goods_received" | "goods_consumed" | "payment_ordered" | "created",
  performed: {
    by: string,          // User._id
    name: string,        // "First Last"
    at: Date,
    role: {
      id: string,        // roleId (UUID)
      name: string,      // "Manager" | "Admin" | "UnitHead" | etc.
      scopeType?: string, // "organization" | "unit"
      scopeId?: string,
    },
  },
  unit?: {
    _id: string,
    name: string,
  },
  details?: object,      // Action-specific extra fields
}
```

### Product Classification Hierarchy (Warehouse)

The system implements a 4-level product classification hierarchy:
1. **WareType** (top-level category) → e.g. "Laboratory Equipment"
2. **WareClass** (subtype of WareType) → e.g. "Hematology"
3. **WareGroup** (subtype of WareType, M:N with WareClass) → e.g. "Kit"
4. **WareModel** (specific model name, belongs to all 3 above) → e.g. "TSH Kit"
5. **Ware** (actual product, links to all 4 + Manufacturer) → e.g. "TSH Kit ZistShimi"
6. **Stuff** (store inventory of a Ware) → specific quantity and price at a Store

WareClass and WareGroup have an M:N relationship defined on **WareGroup** side (no join table — native NoSQL M:N). See "Warehouse Relation Map" below.

### Store Management

Stores are seller entities with:
- Location (city, state)
- Contact and address info
- StoreHead (User who manages the store)
- Extended info: bank, certificates, legal type, email, economic code
- Supported WareTypes (M:N)
- Delivery settings (city/state/country delivery times, fast delivery)
- Status lifecycle (NotConfirmed → Confirmed → Suspension)
- Rating and sales statistics

## Project Structure

```
lesanSatek/back/
├── deno.json               # Deno project configuration
├── mod.ts                  # Main application entry point
├── Dockerfile              # Multi-stage Docker configuration
├── declarations/           # Generated type declarations
├── models/                 # Data model definitions
│   ├── mod.ts              # Model exports
│   ├── excludes.ts         # Field exclusion lists
│   ├── *.ts                # Individual model files
│   └── utils/              # Model utilities
├── src/                    # API route and logic implementations
│   ├── mod.ts              # Functions setup module
│   ├── user/               # User actions (12 actions)
│   ├── file/               # File actions
│   ├── tag/                # Tag actions
│   ├── organization/       # Organization actions
│   ├── unit/               # Unit actions
│   ├── process/            # Process actions (+ activateProcess, duplicateProcess)
│   ├── processStep/        # ProcessStep actions
│   ├── stepApproval/       # StepApproval actions (+ submitDecision)
│   ├── purchasingRequest/  # PurchasingRequest actions (+ submit, warehouseCheck, getHistory, addStuff, removeFromPurchase, selectTenderOffer, removeTenderSelection, updateStuffStatus, finalize, getPendingByUnit, checkStoreAvailability)
│   ├── tender/             # Tender CRUD + close + award
│   ├── tenderOffer/        # TenderOffer submit + read set
│   ├── inventory/          # Inventory CRUD + adjust + transfer + getWarehouseInventory
│   ├── stockMovement/      # StockMovement read-only (+ remove)
│   ├── goodsReceipt/       # GoodsReceipt CRUD
│   ├── paymentOrder/       # PaymentOrder CRUD + markPaid
│   ├── fiscalYear/         # FiscalYear CRUD + close
│   ├── budgetLine/         # BudgetLine CRUD + getBudgetReport + getYearEndReport + deductDirect
│   ├── budgetAllocation/   # BudgetAllocation add + get + gets + remove
│   ├── budgetEncumbrance/  # BudgetEncumbrance add + release + convertToSpend
│   ├── consumption/        # Consumption CRUD (add triggers removeStock)
│   ├── account/            # Chart of accounts + seedDefaultChartOfAccounts
│   ├── accountingPeriod/   # Periods + closePeriod
│   ├── costCenter/         # Cost centers
│   ├── journalEntry/       # postManual + getTrialBalance / getIncomeStatement / getGeneralLedger
│   ├── journalEntryLine/   # read-only journal lines
│   ├── correspondence/            # 29 acts: lifecycle, routing, inbox/outbox, stats, automation
│   ├── correspondenceRouting/     # routings + decide/complete/getMyTasks
│   ├── correspondenceSignature/   # signatures + sign/reject
│   ├── correspondenceTemplate/    # templates + renderPreview/duplicate/activate
│   ├── correspondenceCategory/    # category tree
│   ├── correspondenceRule/        # automation rules + test/activate
│   ├── correspondenceLink/        # entity links
│   ├── correspondenceNotification/# inbox notifications + dispatch/read
│   ├── state/              # State actions
│   ├── city/               # City actions
│   ├── manufacturer/       # Manufacturer actions
│   ├── wareType/           # WareType actions
│   ├── wareClass/          # WareClass actions
│   ├── wareGroup/          # WareGroup actions
│   ├── wareModel/          # WareModel actions
│   ├── ware/               # Ware actions
│   ├── stuff/              # Stuff actions
│   └── store/              # Store actions
├── uploads/                # Static file uploads directory
└── utils/                  # Utility functions (context, grantAccess, activeRole, setToken, setUser, stepEvaluator, checkFeature, checkWareModelAccess, inventoryManager, etc.)
```

## E2E Testing

### Coverage

`http/e2e.json` is the full-coverage suite: **870 entries exercising 328 / 328 registered
acts across 43 models** (788 pass, 82 intentional failures, 0 problems on a fresh DB).

### The file is generated — do not hand-edit it

`ignore-scripts/_build_e2e.py` is the source of truth:

```bash
python3 ignore-scripts/_build_e2e.py     # rewrites back/http/e2e.json
```

Add or change entries **in the generator**, then regenerate. Coverage lives in
`coverage_seed / coverage_reads / coverage_updates / coverage_flows / coverage_users /
coverage_correspondence / coverage_deletion_chain / coverage_negative / coverage_teardown`,
all invoked from `full_coverage()` after the Alpha/Beta business flows and the isolation
matrix. The `cov-*` sandbox organization is created, exercised and then fully deleted, so
the documented Alpha/Beta end state is preserved.

### Running it

Start a throwaway instance (never the developer's own database — `user.tempUser` requires
an empty `user` collection):

```bash
cd back
MONGO_DB=lesanSatek_e2e APP_PORT=1370 ENV=development deno run --allow-all mod.ts
```

- **Playground**: `http://localhost:1370/playground` → E2E tab → import `e2e.json` → Run.
- **Local runner**: `python3 ignore-scripts/_run_e2e.py --file back/http/e2e.json
  --base-url http://127.0.0.1:1370 --continue` — it mirrors the playground semantics.

Because the suite is stateful and ordered, a repeat run needs a fresh `MONGO_DB`. Note that
indexes (including the `$text` indexes that `search` filters require) are created at server
boot, so **drop the database before starting the server**, not after.

### Expected failures (Lesan ≥ 0.2.4)

Any entry may carry `"expectedFailure": { "message": "<substring>" }`. The playground
runner marks the entry **passed** only when the response has `success: false` **and**
`body.message` contains that substring; an empty `message` accepts any failure. A success,
or a different error message, is reported as a real failure. The local runner applies the
same rule. Prefixes `iso-`, `authz-`, `neg-` and `cov-neg-` are the intentional-failure
blocks.

### When a run fails

Fix the generator (payload shape, projection, capture path, actor role) and regenerate.
Do not patch `e2e.json` directly, and do not weaken an assertion to make it pass — if the
behaviour itself is wrong, record it as a backend finding.

### Other files

`http/e2e-with-remove.json` (older single-org suite), `http/accounting-e2e.json`,
`http/Configdata.json` and `http/_tests__/*.json` (per-domain hand-written samples) are
kept for reference but are superseded by `e2e.json`.

## Building and Running

### Development Environment

```bash
cd back/
deno task bc-dev  # Runs with auto-reload for development
```

### Production Deployment

```bash
docker build --target production -t lesansatek-backend:production .
```

## Environment Configuration

- `MONGO_URI`: MongoDB connection string (defaults to "mongodb://127.0.0.1:27017/")
- `MONGO_DB`: database name (defaults to "lesanSatek")
- `ENV`: Environment mode (development/production) — the playground is served only in `development`
- `APP_PORT`: Application port (defaults to **1370** in `mod.ts`; `.env.backend` overrides it to 1405)
- `TOKEN_KEY`: JWT signing key

## API Documentation

The backend provides an API playground accessible at `/playground` when running in development mode.

## Development Conventions

### Backend (Deno/Lesan)
- Uses Lesan framework for API generation and data modeling
- TypeScript with strict typing
- Zod-like validation syntax for schema definitions
- Auto-generated type declarations for frontend integration (`typeGeneration: true` in `coreApp.runServer()` — run `deno task bc-dev` to regenerate `declarations/` folder)
- MongoDB ODM with relationship support
- Relations are one-directional (define on owning model only)
- Separate pure field updates from relation updates
- Product hierarchy is denormalized in Ware and Stuff for query efficiency
- Unit.organization is denormalized (set on all units, not just top-level) for query efficiency
- Prefer deleting redundant models rather than maintaining them (Employee → merged into User, Department → deleted entirely)

### Mandatory Conventions (enforced by the E2E suite)

1. **Strip `activeRoleId` before treating remaining `set` keys as data.** Every act body
   carries a mandatory `activeRoleId` (from `activeRoleMixin`). Handlers that build a
   relation map generically — `set: { _id, ...relations }` then
   `Object.entries(relations)` — MUST destructure `activeRoleId` out first:
   ```ts
   const { set: { _id, activeRoleId: _activeRoleId, ...relations }, get } = body.details;
   ```
   Five `updateRelations` handlers (budgetLine, fiscalYear, stuff, wareClass, wareModel)
   shipped without this and were therefore completely unusable; the E2E suite now covers
   every `updateRelations` act so the pattern cannot regress.
2. **Every `type: "multiple"` reverse relation needs `limit` and `sort`.** Lesan's
   `findOneAndUpdate` reads `actualRelatedRel.sort.field` for each `multiple` reverse
   relation with no guard, so an omitted `sort` makes *every* update on the owning model
   crash with `Cannot read properties of undefined (reading 'field')`. Use the house style:
   `limit: 50, sort: { field: "_id", order: "desc" as RelationSortOrderType }`.
3. **`count` acts project `{ qty: 1 }`** everywhere except the accounting models
   (account, accountingPeriod, costCenter, journalEntry, journalEntryLine), which use
   `{ count: 1 }`. `consumption.count` takes `{}`. All eight correspondence `count` acts —
   and `correspondence.bulkAction / classify / getLinkedContext / getStats / runAutomation /
   suggestRouting`, `correspondenceRouting.getMyTasks`, `correspondenceTemplate.renderPreview`
   — declare **no** `get` key at all, so the request body must omit it entirely.
4. **`remove` acts project `{ success: 1 }`.**
5. **Report/custom-named acts with `get: object({})` must receive `{}`**
   (budgetLine.getBudgetReport, budgetLine.getYearEndReport, journalEntry.getTrialBalance /
   getIncomeStatement / getGeneralLedger, unit.getOrgChart, purchasingRequest.getHistory,
   user.dashboardStatistic).
6. **Optional date fields do not accept ISO strings.** `optional(coerce(date(), string(), …))`
   does not inherit the coercer in superstruct, so an ISO string is rejected; only the
   non-optional `coerce(date(), string(), …)` declarations accept strings. Omit optional
   date fields from JSON payloads rather than sending a string.
7. **`inventory.adjust` is an absolute set, not a delta**, and writes no `StockMovement`.
   Only `addStock` / `removeStock` paths (goods receipt, transfer, consumption) produce
   audit rows.
8. **`correspondenceRule.add` declares `actions[].params` as `object({})`**, which
   superstruct rejects any non-empty key against. Rule actions therefore cannot carry
   parameters until that validator is widened.

## Lesan Framework Patterns

### Model Definition
```typescript
export const model_pure = {
  name: string(),
  description: optional(string()),
  ...createUpdateAt,
};

export const model_relations = {
  relationName: {
    schemaName: "targetModel",
    type: "single" as RelationDataType,
    optional: true,
    excludes: target_excludes,
    relatedRelations: {
      reverseRelation: {
        type: "multiple" as RelationDataType,
        limit: 50,
        sort: { field: "_id", order: "desc" as RelationSortOrderType },
      },
    },
  },
};

export const modelFactory = () =>
  coreApp.odm.newModel("modelName", model_pure, model_relations);
```

### Action Pattern
Each action has 3 files in a subdirectory:
- `mod.ts` - Registers the action with Lesan
- `[action].fn.ts` - Function implementation
- `[action].val.ts` - Validator definition

```typescript
// add/mod.ts
export const addSetup = () =>
  coreApp.acts.setAct({
    schema: "modelName",
    fn: addFn,
    actName: "add",
    preAct: [setTokens, setUser, grantAccess([{ roles: ["Manager"] }])],
    validator: addValidator(),
    validationRunType: "create",
  });

// add/add.val.ts
export const addValidator = () => object({
  set: object({ ...activeRoleMixin, ...model_pure, relationId: objectIdValidation }),
  get: selectStruct("modelName", 1),
});

// add/add.fn.ts
export const addFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { user }: MyContext = coreApp.contextFns.getContextModel() as MyContext;
  const { activeRoleId, ...rest } = set;
  return await model.insertOne({
    doc: rest,
    projection: get,
    relations: { relationName: { _ids: [new ObjectId(set.relationId)] } },
  });
};
```

### One-Directional Relations — Never Duplicate

Relations are strictly one-directional. When Model A defines a relation to Model B with `relatedRelations`, Lesan automatically creates and manages the reverse on Model B. **Never define the same relation on both models.**

**✅ Correct pattern — define relation on the "child" only:**
```typescript
// models/child.ts — THIS IS CORRECT
export const child_relations = {
  parent: {
    schemaName: "parent",
    type: "single",
    optional: false,
    relatedRelations: {
      // Lesan auto-creates parent.children from this
      children: {
        type: "multiple",
        limit: 50,
        sort: { field: "_id", order: "desc" },
      },
    },
  },
};
```

```typescript
// models/parent.ts — Just define its own relations
export const parent_relations = {
  // No "children" relation here — Lesan handles it automatically
};
```

**❌ Wrong pattern — never define reverse on the parent:**
```typescript
// models/parent.ts — DON'T DO THIS
export const parent_relations = {
  children: {  // ❌ This creates duplicates and errors
    schemaName: "child",
    type: "multiple",
    relatedRelations: { parent: ... },
  },
};
```

**Key rule:** The model that "belongs to" another model (has the foreign key) defines the relation. The parent model stays clean — Lesan embeds the reverse automatically.

**Examples in this codebase:**
- `wareClass.ts` defines `wareType` with `relatedRelations: { wareClasses: {...} }` → Lesan auto-creates `wareType.wareClasses`
- `wareGroup.ts` defines `wareType` with `relatedRelations: { wareGroups: {...} }` → Lesan auto-creates `wareType.wareGroups`
- `wareGroup.ts` defines `wareClasses` (M:N) with `relatedRelations: { wareGroups: {...} }` → Lesan auto-creates `wareClass.wareGroups`
- `wareModel.ts` defines `wareType`, `wareClass`, `wareGroup` with proper `relatedRelations`
- `ware.ts` defines `manufacturer`, `wareType`, `wareClass`, `wareGroup`, `wareModel`, `stuffs` — all ware's own relations
- `stuff.ts` defines `ware`, `store`, `wareType`, `wareClass`, `wareGroup`, `wareModel` — all stuff's own relations

**What NOT to define on parent models (❌ Wrong — fixed):**
- `wareType` should NOT define `wareClasses`, `wareGroups`, `wareModels`, `wares`, `stuffs` (these are child relations)
- `manufacturer` should NOT define `wares` (ware already defines `manufacturer`)
- `store` should NOT define `stuffs` (stuff already defines `store`)

### Lesan Relation Storage Model — Single Relations Are Embedded

Lesan **embeds** single-type relations directly in the parent document as an inline subdocument containing the full related object (all pure fields + `_id`). This means:

- **No performance penalty**: A `type: "single"` relation is just a nested object in the same document. Reading it requires zero additional queries or joins.
- **Fully indexable**: You can create MongoDB indexes on relation sub-fields like `relatedModel._id` or `relatedModel.name` just as you would on any top-level field.
- **No denormalization needed for performance**: Storing `relatedModelId` and `relatedModelName` as separate pure fields provides no query or speed advantage over a single Lesan relation — the data lives in the same document either way.

Use Lesan relations by default for single-model references. Only resort to pure-field IDs/names when the referenced model may be deleted and you need the reference to survive (orphan resilience), or when the data must be an immutable snapshot that should not track source-of-truth updates.

### `hardCascade` in Lesan `deleteOne`

Lesan's `deleteOne` method accepts an optional `hardCascade` boolean. Understanding its behavior is critical for correct deletion order in E2E tests and production code.

**Without `hardCascade` (default — safe):**
- Deleting a **child** removes it from the parent's embedded reverse array **automatically**. No manual cleanup needed.
- Deleting a **parent** is **blocked** if children still reference it via a reverse relation. Lesan returns an error telling you to handle children first.
- This ensures data integrity — you can always delete children safely, but you cannot accidentally orphan them.

**With `hardCascade: true` (dangerous):**
- Deleting a **parent** **cascade-deletes all children** that reference it via the reverse relation.
- Use only when you are certain you want to delete entire trees of data.
- Inadvisable for routine use — a wrong `hardCascade` can silently wipe large amounts of related data.

**Practical example — Country → City:**

```typescript
// models/city.ts (child defines the relation)
city_relations = {
  country: {
    schemaName: "country",
    type: "single",
    optional: false,
    relatedRelations: {
      // Lesan auto-creates country.cities from this
      cities: { type: "multiple", limit: 999, sort: { field: "_id", order: "desc" } },
    },
  },
};

// models/country.ts (pure fields only — no cities relation here)
country_pure = { name: string(), code: string(), ...createUpdateAt };
```

| Action | `hardCascade` | Result |
|--------|---------------|--------|
| `city.deleteOne({ filter })` | not passed / `false` | ✅ City deleted. Country's embedded `cities` array auto-cleaned. |
| `country.deleteOne({ filter })` | not passed / `false` | ❌ Blocked: "please clear cities relation before deletion" |
| `country.deleteOne({ filter, hardCascade: true })` | `true` | ✅ Country deleted. **All its cities cascade-deleted**. |

**Pattern in remove functions (this codebase):**
```typescript
// Every remove.fn.ts follows this exact pattern:
return await modelName.deleteOne({
  filter: { _id: new ObjectId(_id as string) },
  hardCascade: hardCascade || false,  // default: no cascade
});
```

Setting `hardCascade: false` explicitly means "use default safe behavior" — child deletion auto-cleanup works, parent deletion is blocked. Do NOT change this to a conditional (only pass `hardCascade` when true), because `hardCascade: false` and omitting `hardCascade` are semantically identical in Lesan — both mean "default safe mode."

**Bottom line:** Always delete children first, never rely on `hardCascade` for routine cleanup. The E2E remove order MUST delete from leaf nodes upward (children before parents).

### Denormalized Hierarchy Pattern
Ware and Stuff models use denormalized relations to WareType, WareClass, WareGroup, and WareModel. Unit.organization is also denormalized. This enables:
- Filtering by any level of the hierarchy without joins
- Querying all items in a category efficiently
- Consistent hierarchy traversal

## Complete Model & API Reference

### Organizational Models

| Model | Acts | Special Endpoints | Auth Required |
|-------|------|-------------------|---------------|
| **User** | addUser, get, gets, update, updateRelations, remove, count | login, register, tempUser, getMe, dashboardStatistic, addOrRemoveRoles | Mixed (login/register/tempUser: public; getMe: auth only; all others: auth + activeRoleId) |
| **File** | get, gets, getFiles, update, uploadFile | - | Mixed |
| **Tag** | add, get, gets, update, remove, count | - | Mixed |
| **Organization** | add, get, gets, update, updateRelations, remove, count | - | Mixed |
| **Unit** | add, get, gets, update, updateRelations, remove, count | type filter in gets/count; UnitHead can CRUD their own units | Mixed |
| **Process** | add, get, gets, update, updateRelations, remove, count | activateProcess, duplicateProcess | Mixed |
| **ProcessStep** | add, get, gets, update, updateRelations, remove, count | auto-reorders on add/remove/update | Mixed |

### Procurement & Purchasing Models

| Model | Acts | Custom Actions | Auth Required |
|-------|------|----------------|---------------|
| **StepApproval** | add, get, gets | submitDecision | Mixed |
| **PurchasingRequest** | add, get, gets, update, updateRelations, remove, count | submit, getHistory, assignStore, warehouseCheck, checkStoreAvailability | Mixed |
| **PurchaseOrderItem** | add, get, gets, update, updateRelations, remove, count | - | Mixed |
| **Tender** | add, get, gets, update, updateRelations, remove, count | close, award | Mixed |
| **TenderOffer** | get, gets | submit (by vendors) | Mixed |

### Warehouse/Inventory Models

| Model | Acts | Pure Fields | Auth Required |
|-------|------|-------------|---------------|
| **State** | add, get, gets, update, remove, count | name, enName | Mixed |
| **City** | add, get, gets, update, updateRelations, remove, count | name, enName | Mixed |
| **Manufacturer** | add, get, gets, update, updateRelations, remove, count | name, enName, country | Mixed |
| **WareType** | add, get, gets, update, remove, count | name, enName | Mixed |
| **WareClass** | add, get, gets, update, updateRelations, remove, count | name, enName | Mixed |
| **WareGroup** | add, get, gets, update, updateRelations, remove, count | name, enName | Mixed |
| **WareModel** | add, get, gets, update, updateRelations, remove, count | name, enName | Mixed |
| **Ware** | add, get, gets, update, updateRelations, remove, count | name, enName, brand, price, orderedNumber, irc, umdns, gtin, photoUrl | Mixed |
| **Stuff** | add, get, gets, update, updateRelations, remove, count | inventoryNo, price, hasAbsolutePrice, pricePercentage, expiration, barcode, qrc, isBarcodeSet, isQrcSet, isExpirationNear, photoUrl, apiId, apiLink, availableLongPayment, month price fields | Mixed |
| **Store** | add, get, gets, update, updateRelations, remove, count | name, address, location, contact, logoUrl, ceoname, workingHours, delivery times, fastDelivery, isAvailableInHolidays, status, score, totalSoldAmount, totalSoldNum, email, storeType, economicCode, postalCode, certificateUrl, bankCardNumber, shebaNumber, nameOfAccountHolder, bankName, certificateNumber, registerNumber, certificateExpireDate, legalPerson, nationalId | Mixed |
| **Inventory** | add, get, gets, update, count | adjust, transfer (custom) | Mixed |
| **StockMovement** | get, gets, count | read-only (created by system) | Mixed |
| **Consumption** | add, get, gets, count | add triggers removeStock | Mixed |

### Budget & Finance Models

| Model | Acts | Custom Actions | Auth Required |
|-------|------|----------------|---------------|
| **FiscalYear** | add, get, gets, update | close | Mixed |
| **BudgetLine** | add, get, gets, update, count | getBudgetReport, getYearEndReport | Mixed |
| **BudgetAllocation** | add, get, gets | add increments totalAllocated | Mixed |
| **BudgetEncumbrance** | add, get, gets | release, convertToSpend | Mixed |
| **GoodsReceipt** | add, get, gets, update | add triggers inventory + auto-flows | Mixed |
| **PaymentOrder** | add, get, gets, update | markPaid | Mixed |

### User Roles
- Manager, Admin, OrgHead, UnitHead, StoreHead, Employee, Ordinary
- `isGhost` boolean replaces the former "Ghost" level. Ghost users keep the bootstrap bypass only while the selected active role has no scope; scoped roles are enforced normally.
- Each role has a unique `roleId` (UUID), `name`, optional `scopeType` ("organization" | "unit" | "store"), and optional `scopeId`.
- *DeptHead was removed when Department model was eliminated.*
- *Level was fully replaced by the `roles` array. Single-level no longer exists.*

### Authorization model

Authorization has three layers, and each action must use the right one:

1. **Role gate — `grantAccess(checks)`.** Declares which roles may invoke an action (and optional features). It reads the caller's `activeRoleId`, finds that role on the loaded user, and enforces `isRoleAllowed`. It does **not** trust payload-supplied organization/unit/store IDs.
2. **DB-derived tenant checks — `scopeResolvers`, `writeScope`, `readScope`.** Scope is resolved from the database target (the unit, process, request, store, etc. named by the payload) and compared with the active role's `scopeType`/`scopeId`. Never derive scope from a client-provided `scopeId`. `readScope` builds Mongo filters for list/get endpoints so a payload filter cannot widen results.
3. **Object rules — shared services.** Cross-cutting checks such as `checkStoreHeadAccess`, `checkFinanceUnitAccess`, `checkWareModelAccess`, `consumptionScope`, and role assignment authority live in shared utilities/services used by every relevant action.

Shared scope helpers:

- `utils/readScope.ts`: `unitScope` / `organizationScope` (aliases of `unitReadScope` / `organizationReadScope`) build authoritative Mongo filters for list/get endpoints. `userReadFilter` handles user lists.
- `utils/financeScope.ts`: resolves and enforces Finance-unit scoping for budget, payment, and receipt actions.
- `src/purchasingRequest/readScope.ts`: `loadPurchasingRequestForActor` loads a PR and enforces read scope; `assertCanWritePurchasingRequest` asserts write scope. Tender `add`, `close`, and `award` load the linked PR and assert write access before mutating; tender `update`, `updateRelations`, and `remove` are Manager/Admin-only.
- `src/user/shared/assignRoles.ts`: `actorCanManageUser` / `loadUserTargetContextForActor` / `userTargetScope` resolve the target user's full organization and unit memberships (any-org / any-unit intersection, never `organizations[0]`).

**Every write must load the target and scope-check it; role-only `grantAccess` is insufficient.** A role gate proves *who* the caller is, not *which* tenant object they may mutate. Load the target document (or its owning PR/unit/store), derive scope from the database, and reject mismatches before any mutation.

Bypass rules:

- **Manager / Admin** bypass scope checks and feature checks (they still must be listed in a `grantAccess` check).
- **Ghost** (`user.isGhost`) bypasses role, feature, and scope checks only when the selected active role has no scope (the bootstrap `Ordinary` role from `tempUser`). Scoped ghost roles (`OrgHead`, `UnitHead`, `StoreHead`, or any role carrying `scopeType`/`scopeId`) are enforced exactly like non-ghost users.
- **Shared scope bypass rule**: `utils/authzPolicy.ts` exports `isGhostScopeBypass` and `isScopeBypass`. Read, write, grant, finance, inventory, and role-assignment paths must use these helpers instead of testing `isGhost` directly. Manager/Admin still bypass scope/feature checks but must be listed in a `grantAccess` check.

Role assignment matrix (`assignableRoles` in `utils/authzPolicy.ts`):

| Actor | May assign | Scope constraint |
|-------|-----------|------------------|
| Manager | All roles | Any |
| Admin | All roles except Manager | Any |
| OrgHead | OrgHead, UnitHead, Employee, Ordinary | Within own organization |
| UnitHead | Employee, Ordinary | Within own unit |

Unit types include `Finance` (used by finance/warehouse operations). Unit features are loaded onto the user by `setUser` (including the units in the active role's scope) so `hasFeature` can evaluate them without leaking across units.

### Pricing Logic (Stuff)
1. **Ware.price** is the system base price.
2. **Stuff** can be priced:
   - **Absolute**: `hasAbsolutePrice = true`, uses `Stuff.price` directly.
   - **Percentage**: `pricePercentage` is applied to `Ware.price` → `stuffPrice = warePrice * (1 + pricePercentage/100)`.
3. **Long payment prices**: For each month, if a `{month}MonthPricePercent` is set, the price = `ware.price * (1 + percent/100)` (or `stuffPrice` if `isExpirationNear`).

### Remove Endpoints

**39 models** expose a remove endpoint (`user` names it `removeUser`):
Account, AccountingPeriod, BudgetAllocation, BudgetEncumbrance, BudgetLine, City,
Consumption, Correspondence, CorrespondenceCategory, CorrespondenceLink,
CorrespondenceRouting, CorrespondenceRule, CorrespondenceTemplate, CostCenter, File,
FiscalYear, GoodsReceipt, Inventory, Manufacturer, Organization, PaymentOrder, Process,
ProcessStep, PurchasingRequest, State, StepApproval, StockMovement, Store, Stuff, Tag,
Tender, TenderOffer, Unit, User, Ware, WareClass, WareGroup, WareModel, WareType.

Each accepts `{ _id, activeRoleId, hardCascade?: boolean }` and follows the standard
`deleteOne` pattern. Every one projects `{"success": 1}` — **not** `{"_id": 1}`.

Domain guards that override the generic pattern:

- `correspondence.remove` — only `Draft` documents. Registered correspondence is an audit
  trail and can only be dropped through a cascading delete of its organization.
- `accountingPeriod.remove` — `closed` and `locked` periods cannot be deleted.
- `costCenter.remove` — refused once the center has journal entries.
- `budgetEncumbrance.remove` / `release` / `convertToSpend` — go through
  `checkFinanceUnitAccess`, so a Finance unit must exist in the actor's scope.

`hardCascade` default behaviour (children first, parents blocked) is unchanged — see
"`hardCascade` in Lesan `deleteOne`" above.

## Complete Relation Maps

### Organizational Relation Map

```
User
  ├── avatar (File)
  ├── organizations (Organization) [multiple, optional]
  └── units (Unit) [multiple, optional]

Organization
  ├── logo (File)
  ├── creator (User)
  └── (departments removed)

Unit
  ├── organization (Organization) [optional, denormalized on all units]
  ├── parentUnit (Unit) [optional, self-referential for tree]
  ├── head (User) [optional]
  └── type: enum (General|Warehouse|Logistics|Production|Administration|Expert)
  └── attributes: address, phone, email, warehouseCapacity, hasColdStorage, fleetSize, serviceRadius (optional)

Process
  ├── organization (Organization)
  ├── createdBy (User)
  ├── unit (Unit) [optional — scoping]
  ├── wareType (WareType) [optional — scoping]
  ├── wareClass (WareClass) [optional — scoping]
  ├── wareGroup (WareGroup) [optional — scoping]
  ├── wareModel (WareModel) [optional — scoping]
  └── ware (Ware) [optional — scoping]

ProcessStep
  ├── process (Process)
  └── assigneeGroups [embedded: array({ operator, unitIds })]

PurchasingRequest
  ├── process (Process) [optional — null for Draft]
  ├── requester (User)
  ├── requestingUnit (Unit)
  ├── attachments (File)
  ├── goodsReceipts (GoodsReceipt) [multiple]
  ├── paymentOrders (PaymentOrder) [multiple]
  └── budgetLine (BudgetLine) [single, optional]

StepApproval
  ├── purchasingRequest (PurchasingRequest)
  ├── processStep (ProcessStep)
  ├── unit (Unit)
  └── decidedBy (User) [optional]

StepApproval
  ├── purchasingRequest (PurchasingRequest)
  ├── processStep (ProcessStep)
  ├── unit (Unit)
  └── decidedBy (User) [optional]
```

### Procurement Relation Map

```
PurchaseOrderItem
  ├── purchasingRequest (PurchasingRequest) [single]
  ├── assignedFrom (Store) [single, optional]
  ├── assignedBy (User) [single, optional]
  └── tenderOffer (TenderOffer) [single, optional]

Tender
  ├── purchasingRequest (PurchasingRequest) [single]
  ├── createdBy (User) [single]
  ├── assignedVendors (Store) [multiple, optional]
  └── offers (TenderOffer) [multiple, optional]

TenderOffer
  ├── tender (Tender) [single]
  ├── store (Store) [single]
  └── purchaseOrderItem (PurchaseOrderItem) [single, optional]
```

### Warehouse & Inventory Relation Map

```
Manufacturer
  └── (wares via relatedRelations from ware.manufacturer) [multiple]

WareType
  ├── creator (User) [single]
  └── (wareClasses via relatedRelations from wareClass.wareType) [multiple]
  └── (wareGroups via relatedRelations from wareGroup.wareType) [multiple]
  └── (wareModels via relatedRelations from wareModel.wareType) [multiple]
  └── (wares via relatedRelations from ware.wareType) [multiple]
  └── (stuffs via relatedRelations from stuff.wareType) [multiple]

WareClass
  ├── creator (User) [single]
  ├── wareType (WareType) [single]
  ├── wareGroups (WareGroup) [multiple, M:N via wareGroup.wareClasses]
  ├── wareModels (WareModel) [multiple]
  ├── wares (Ware) [multiple]
  └── stuffs (Stuff) [multiple]

WareGroup
  ├── creator (User) [single]
  ├── wareType (WareType) [single]
  ├── wareClasses (WareClass) [multiple, M:N, limit: 50]
  ├── wareModels (WareModel) [multiple]
  ├── wares (Ware) [multiple]
  └── stuffs (Stuff) [multiple]

WareModel
  ├── creator (User) [single]
  ├── wareType (WareType) [single]
  ├── wareClass (WareClass) [single]
  ├── wareGroup (WareGroup) [single]
  ├── wares (Ware) [multiple]
  └── stuffs (Stuff) [multiple]

Ware
  ├── creator (User) [single]
  ├── manufacturer (Manufacturer) [single, optional]
  ├── wareType (WareType) [single]
  ├── wareClass (WareClass) [single]
  ├── wareGroup (WareGroup) [single]
  ├── wareModel (WareModel) [single]
  └── stuffs (Stuff) [multiple]

Stuff
  ├── ware (Ware) [single]
  ├── store (Store) [single]
  ├── wareType (WareType) [single, denormalized]
  ├── wareClass (WareClass) [single, denormalized]
  ├── wareGroup (WareGroup) [single, denormalized]
  └── wareModel (WareModel) [single, denormalized]

Store
  ├── storeHead (User) [single, optional]
  ├── city (City) [single, optional]
  ├── state (State) [single, optional]
  └── wareTypes (WareType) [multiple, M:N]
  └── (purchaseOrderItems auto-generated from purchaseOrderItem.assignedFrom via Lesan) [multiple, optional]

Inventory
  ├── unit (Unit) [single — inventory owner]
  ├── warehouseUnit (Unit) [single, optional — org warehouse]
  ├── wareModel (WareModel) [single]
  └── ware (Ware) [single, optional]

StockMovement
  ├── unit (Unit) [single]
  ├── createdBy (User) [single]
  └── store (Store) [single, optional]

Consumption
  ├── unit (Unit) [single]
  ├── consumedBy (User) [single]
  ├── inventory (Inventory) [single, optional]
  ├── wareModel (WareModel) [single]
  └── ware (Ware) [single, optional]
```

### Budget & Finance Relation Map

```
FiscalYear
  └── budgetLines (BudgetLine) [multiple]

BudgetLine
  ├── fiscalYear (FiscalYear) [single]
  ├── organization (Organization) [single]
  ├── unit (Unit) [single, optional]
  ├── wareType (WareType) [single, optional]
  ├── allocations (BudgetAllocation) [multiple]
  ├── encumbrances (BudgetEncumbrance) [multiple]
  └── (purchasingRequests auto-generated from purchasingRequest.budgetLine via Lesan) [multiple, optional]

BudgetAllocation
  ├── budgetLine (BudgetLine) [single]
  └── allocatedBy (User) [single]

BudgetEncumbrance
  ├── budgetLine (BudgetLine) [single]
  └── createdBy (User) [single]

GoodsReceipt
  ├── purchasingRequest (PurchasingRequest) [single]
  ├── receivedBy (User) [single]
  └── receivingUnit (Unit) [single]

PaymentOrder
  ├── purchasingRequest (PurchasingRequest) [single]
  ├── issuedBy (User) [single]
  ├── approvedBy (User) [single, optional]
  ├── payTo (Store) [single]
  └── financialUnit (Unit) [single]
```
