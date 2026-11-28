# Tasteo Domain Spec: business facts and policies

Status: implemented (September to November 2026; the step-by-step history is in git). Written from the code as it was on 2026-09-19. Every "Today" line describes the code before the rewrite, with `file:line` from that date. Every "Rule" line is what must hold once the refactor lands. Items marked **DECISION** need the owner's call before implementation; a recommendation is given for each.

---

## 0. Why this document exists

The September 2026 audit found the same business fact produced by several code paths that perform different side effects. The clearest case: "an order is committed to the kitchen" deducts stock only when triggered from the kitchen-display bump to `preparing` (`convex/lib/orderLifecycleMutationHandlers.ts:638`), never from quick-sale payment or table checkout. The same pattern repeats for "order paid" (six writers, one logs history, three issue invoices), "table freed" (14 write sites, 4 different predicates), "session closed" (4 sites with divergent cleanup) and "item availability changed" (manual and automatic writers that do not know about each other).

The cause is architectural: business rules live inside individual mutation handlers, so the screen that happens to call a given handler decides which rules run. This spec fixes that by naming every business fact, stating the single function allowed to produce it, and listing the policies that must run when it is produced. Screens, API routes and webhooks may only request a fact. They may never implement one.

## 1. Vocabulary

- **Bounded context**: an area of the business with its own language and tables. Tasteo has seven (section 3).
- **Aggregate**: a cluster of documents changed together under one set of invariants (an Order with its items; a Session with its members and payments; an Ingredient with its stock ledger).
- **Business fact / domain event**: something that happened, named in past tense (`OrderPaid`, `StockDeductedForOrder`). Facts are the contract between contexts.
- **Command**: a request to make a fact happen (`payOrder`, `closeShift`). One command produces zero or more facts.
- **Policy**: "when fact X happens, do Y". Policies belong to the consuming context, never to the screen.
- **Ledger**: an append-only table of facts for one aggregate (`inventory_adjustments`, `order_history`, `invoice_audit_log`, `session_payment_transactions`). Ledgers are written by policies, never by handlers, and are never deleted.
- **Projection / read model**: derived data for display or reports (Z-report snapshot, `table_sessions.summary_*`, `restaurant_tables.status`, analytics). Projections consume facts; they never define them.

## 2. Mechanism in Convex

Constraints that shape the design:
- A Convex mutation is one serializable transaction. Everything written inside it commits or rolls back together.
- There is no event bus. Nothing in the codebase uses `ctx.scheduler` today (verified by grep), so every side effect is currently inline.
- Convex per-call limits (16k documents read, 8 MB) apply to anything that runs inline. Policies that scan unbounded data cannot run synchronously.

Decisions:

1. **One application-service module per aggregate**, under `convex/lib/domain/<context>/`. It exports one function per command (`transitionOrderStatus`, `recordPayment`, `closeShift`, `adjustStock`). Each function takes `ctx` and typed args, enforces invariants and the state machine, writes the aggregate, then calls `emit(ctx, fact)`.
2. **Public mutations become thin**: authenticate, authorize, validate args, call one application-service function. No business logic in `convex/*.ts` handler bodies and none in `lib/hooks`. Hooks stop deciding sequencing (today `recipe-builder.tsx:743-760` sequences a create and a sleep client-side and loses data).
3. **`emit` dispatches synchronously** to the registered policies for the fact, inside the same mutation. Synchronous policies are those that must be atomic with the fact: ledger rows, stock changes, invoice issuance, order history, settlement state, table and session projections.
4. **Asynchronous policies** are enqueued from `emit` with `ctx.scheduler.runAfter(0, internal.<context>.on<Fact>, payload)`: notifications, emails, analytics aggregates, anything that reads unbounded data. They must be idempotent, keyed by the fact id.
5. **Every fact is appended to a `domain_events` table**: `restaurant_id`, `aggregate_type`, `aggregate_id`, `fact`, `payload`, `actor` (user id, `guest:<session>`, `system:<webhook|cron>`), `occurred_at`, `correlation_id`, `shift_id` when an open shift exists. This is the audit trail and the replay source for projections. Existing ledgers remain but are written by policies.
6. **Idempotency**: facts with a natural key (order id + transition; payment intent id) are checked before emission. Policies that write ledgers check for an existing row with the same `event_id`.
7. **State machines are data**: allowed transitions live in one table per aggregate (as `convex/lib/orderCore.ts:49-56` already does for order status) and the application service is the only code allowed to patch a status field. A lint rule enforces this (section 11).
8. **Actor is always recorded.** Today guest-created history rows have no `changed_by` (`convex/guestOrders.ts:509-514`) and no "system" actor exists. Every fact carries an actor.

## 3. Bounded contexts

| Context | Root aggregates | Owns tables |
|---|---|---|
| Menu Catalog | Category, Item, OptionGroup, StructuredMenu, PreparationZone, RestaurantConfig | categories, items, item_option_groups, item_options, item_option_links, structured_menus, menu_courses, menu_course_items, preparation_zones, restaurant_operating_hours, *_translations, files |
| Ordering | Order | orders, order_items, order_item_options, order_structured_menus, order_structured_menu_selections, order_history |
| Sessions & Payments | TableSession, Table, Payment | restaurant_tables, restaurant_sections, table_sessions, session_members, session_split_plans, session_payment_transactions, session_payment_allocations, device_sessions |
| Register | Shift | register_shifts, register_reports, register_cash_entries, register_cash_exits, register_internal_consumptions |
| Inventory | Ingredient, Supplier, Recipe, OptionRecipe | ingredients, inventory_adjustments, suppliers, ingredient_suppliers, ingredient_cost_history, item_recipes, item_recipe_items, option_recipe_items |
| Invoicing | InvoiceSeries, Invoice, Customer | invoice_series, invoices, invoice_items, invoice_audit_log, customers |
| Tenancy & Platform | Restaurant (tenant root), User, StaffMembership, Invitation, Subscription, ConnectAccount, SupportRequest, ActionCard, Notification | users, restaurants, restaurant_staff, staff_invitations, invitation_exchange_tokens, client_owner_invites, client_invitation_exchange_tokens, subscription_plans, restaurant_subscriptions, subscription_invoices, restaurant_action_cards, restaurant_notifications, restaurant_support_requests(+events), platform_*, security_*, privacy_*, legal_acceptance_events, data_subject_requests(+events), activity_logs, processed_webhook_events |

Ownership rule: only the owning context's application service writes to its tables. Cross-context effects go through facts and policies. Today `orders` is patched from seven files across three contexts and `restaurant_tables.status` from 14 sites.

## 4. Fact template

Each fact is specified as: **Fact** (past tense) / **Produced by** (the one function) / **Entry points** (screens, routes, webhooks, crons allowed to request it) / **Preconditions** / **Payload** / **Sync policies** / **Async policies** / **Today** (current behavior with citations and which paths skip it). Section 6 uses a compact table form of this template; section 7 gives the cross-context matrix.

## 5. Canonical state machines

### 5.1 Order status
```
pending ──► accepted ──► preparing ──► ready ──► completed
   │            │            │           │
   └────────────┴────────────┴───────────┴──► cancelled
completed ──(only if refunded)──► cancelled
```
- `delivered` exists in the validator (`convex/lib/schemaValidators.ts:129-137`) but is never written; remove it.
- Rule: `transitionOrderStatus` in `convex/lib/domain/ordering/service.ts` is the only writer. `completed` is also reachable from `pending` and `accepted`: a settled order closed without kitchen tracking (quick sale, table close) is done. Step 2 (2026-09-19) routed the update, cancel, quick-sale payment, session close, orphan repair and guest cancel paths through it, and removed the guest cash toggle that regressed `preparing` to `pending`.
- Rule: **OrderCommitted** is a derived fact emitted the first time an order reaches any of `preparing`, `ready`, `completed`, or is paid, whichever comes first. It exists so downstream contexts (stock) do not depend on which status path a restaurant uses.

### 5.2 Order settlement (replaces "payment status")
Today `orders.payment_status` (pending/paid/refunded/cancelled) has no transition table and ten writers, while the session code computes "remaining due" from `order_items.paid_quantity` plus people-mode allocations and never reads `payment_status` (`convex/lib/sessionPayments.ts:244-314`). Two definitions of "paid" coexist and disagree after quick-sale or Stripe payments.

Rule: settlement is a **projection** of the payment ledger. `settled_cents = Σ allocations for the order`, `due_cents = total_after_discount − settled_cents`. `payment_status` is recomputed by the Payments service after every `PaymentRecorded`, `PaymentReverted`, `RefundIssued`, `DiscountApplied`:
```
unpaid (due = total) ──► partially_paid (0 < due < total) ──► paid (due = 0)
paid ──► refunded (RefundIssued, full)   paid ──► partially_refunded
any ──► cancelled (OrderCancelled with settled = 0)
```
No screen and no other context may write `payment_status`. "Mark as unpaid" from the UI becomes a `PaymentReverted` command with a reason. **Implemented in step 3 (2026-09-19):** `syncOrderSettlement` in `convex/lib/domain/payments/service.ts` is the only pending ↔ paid writer; session orders settle from item progress plus people allocations, standalone orders settle from the ledger (payments minus refunds and reversals against the order).

### 5.3 Table session
```
active ──► closed(reason: staff_closed | all_paid_auto_closed | timeout | manual_new_session | table_moved)
```
- `expired` is never written; fold into `closed(reason: timeout)`.
- Rule: `closeSession` is the only writer and always runs the same cleanup (members inactive, placeholders closed, linked tables freed, orders completed or cancelled, projections refreshed). Today four sites diverge (`sessionLifecycleHandlers.ts:563-797`, `:921-970`, `sessionCore.ts:54-113`, `guestOrders.ts:830-848`).

### 5.4 Table status
Rule: `restaurant_tables.status ∈ {available, occupied}` is a **projection**: occupied iff an active session exists on the table. `reserved` and `maintenance` become a separate manual flag (`blocked_reason`) that does not compete with the projection. Only the Sessions service writes the projection, on `SessionOpened`, `SessionClosed`, `TablesJoined`, `TableUnjoined`, `SessionMovedToTable`. Today Ordering also frees tables using a different predicate (`orderLifecycleMutationHandlers.ts:651-662`, `:760-765`, `:815-820`).

### 5.5 Register shift
```
(none) ──openShift──► open ──closeShift──► closed
open ──generateXReport──► open   (append a new X row each time; never replace)
```
- Rule: one open shift per restaurant, enforced by a unique index, not a read-then-insert (`registerShifts.ts:772-784`).
- Rule: `closeShift` refuses when there are active sessions or orders with `due > 0` unless the caller passes an explicit `force` with a reason, and warns when the shift exceeds a configured maximum duration. Today no guard exists (`:1275-1307`), which is how shift 45 swallowed the next morning's orders.
- Rule: Z is a snapshot written once; X snapshots are appended, not replaced (`:1246-1256` today replaces).

### 5.6 Invoice
Spanish invoices have no status field today; `invoiceStatusValidator` is used only by Stripe SaaS invoices. Rule: `document_type ∈ {simplified, full, rectificative}`; `issued → [customer_data_added] → [printed]* → [rectified]`. Issued invoices are immutable except `printed_*`. A `full` invoice is issued when customer NIF is provided at payment time; adding customer data to an already-issued simplified invoice is a **DECISION** (recommended: issue a rectificative plus a new full invoice, since the printed "FACTURA SIMPLIFICADA" already carrying recipient data is what happens today at `invoiceHandlers.ts:474-486`).

### 5.7 Subscription and access
Stripe states map to access as: `active | trialing → allowed`; `past_due → allowed with warning for N days` (**DECISION**, today allowed for tier limits but blocked by the client route guard); everything else `→ blocked`. Rule: the block is enforced in Convex by `requireRestaurantAccess`, not only by the Next route guard (`components/rbac/route-guard.tsx:141-152` is the only enforcement today).

**Plan features.** Independently of access, the tier decides which areas a restaurant can use (`docs/plans.md`): early access granted by a platform admin → `pro`; else the active subscription's plan; else `FREE_TIER` (`full | menu | none`). `requireFeature` / the permission helpers refuse a locked area with `FEATURE_LOCKED`, including public guest ordering. Facts: `FeatureInterestRecorded`, `EarlyAccessGranted`, `EarlyAccessRevoked`, `RestaurantArchived` (idle free restaurant).

### 5.8 Invitation, restaurant lifecycle, support request
Keep as implemented with two fixes: `expired` becomes a persisted transition written by a daily cron; `RestaurantReactivated` restores only the memberships that `RestaurantSuspended` deactivated (today it re-activates every staff row, `platformAdminModerationMutationHandlers.ts:827-876`).

## 6. Fact catalog

Columns: Fact · Rule (producer, preconditions, payload essentials) · Sync policies · Async policies · Today (gap).

### 6.1 Ordering

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| OrderPlaced | `placeOrder(ctx, {origin: staff\|guest\|kiosk\|public, tableId?, sessionId?, lines, actor})`. Server prices every line from the catalog; rejects unavailable items; assigns order code from a counter, not a count. Payload: order id, lines with snapshot prices, origin. | order_history; SessionOpened if none; stock warnings computed (not blocking) | notification if origin guest | Three implementations with divergent pricing: `orderLifecycleMutationHandlers.ts:34-368`, `guestOrders.ts:268-535` (trusts client total, `:366-384`), `public.ts:629-780` (ignores token, hardcodes 21% tax, `:756`). No path checks `is_available`. Order code is count-based and not race-safe (`orderCore.ts:315-344`). |
| OrderAccepted / OrderStartedPreparing / OrderReady / OrderCompleted / OrderCancelled | `transitionOrderStatus`. Preconditions from 5.1. Payload: from, to, reason, actor, `previous_settled_cents`. | order_history; **OrderCommitted** emitted on first commit-worthy transition; on cancelled: settlement recompute | | Validator checked on one path only; `update(status:"cancelled")` skips stock restore and payment flip that `cancel` performs (`orderLifecycleMutationHandlers.ts:582` vs `:672-773`). |
| OrderCommitted | Derived, emitted once per order (idempotent by order id). Payload: order id, lines with option operations, quantities. | Inventory: StockDeductedForOrder | | Only the `preparing` transition triggers deduction (`:638`). Quick-sale (`orderItemPaymentMutationHandlers.ts:775-788`) and checkout/close (`sessionCheckoutHandlers.ts:296,392,428`, `sessionLifecycleHandlers.ts:755-759`) never do. |
| OrderLineAdded / OrderLineQuantityChanged / OrderLineRemoved | `changeOrderLines`. Precondition: order not `completed|cancelled`; if settled > 0, only additions or reductions that keep `paid_quantity ≤ quantity`. Payload: deltas per line. | totals recompute; settlement recompute; if OrderCommitted already emitted: Inventory deducts/restores the delta; order_history | | Guard exists only in `addItem` (`orderItemPaymentMutationHandlers.ts:169-180`); `updateItem` can leave `paid_quantity > quantity`; no history; post-commit changes never touch stock. |
| OrderDeleted | `deleteOrder`. Precondition: settled = 0 and not committed, otherwise cancel instead. | Inventory restores if committed; table projection | | Deletes `order_history` (`:867-874`); `deleteOrderIfNowEmpty` can delete a completed order (`orderCore.ts:214-279`). |
| OrderMovedToTable | Sessions service (see 6.3) emits; Ordering only re-parents. | order_history | | No history (`sessionTableOperations.ts:214-219, 333-339`); discount zeroed on move (`:337`). |

### 6.2 Sessions & Payments

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| SessionOpened | `openSession({tableId, origin, actor})`. One active session per table (unique index). | table projection → occupied; activity_log | | 5 creation sites; staff path creates no member (`sessionLifecycleHandlers.ts:799-852`). |
| GuestJoinedSession / GuestLeftSession | as implemented | device_session, member | | ok |
| TablesJoined / TableUnjoined / SessionMovedToTable / OrderMovedToTable | Sessions service | table projections; activity_log; OrderMovedToTable to Ordering | | Move paths skip logs; discounts dropped on move. |
| **PaymentRecorded** | `recordPayment({sessionId?, orderIds, mode: all\|items\|people, method, charged_cents, tip_cents, discount_cents, allocations, external_ref?, actor})`. **Every** payment, including quick-sale and Stripe, writes one `session_payment_transactions` row and its allocations; `Σ allocations = charged_cents` is asserted. Payload includes `shift_id` (open shift at payment time, see 6.4) and `paid_at`. | allocations; settlement recompute for touched orders (5.2) → may emit OrderPaid per order; OrderCommitted for any order not yet committed; **Invoicing: InvoiceIssued** (one per PaymentRecorded, always, when eligible); Register: none inline (shift consumes the ledger) | notification (guest receipt) | Transaction row written on 3 of 6 paths; `processPayment` overwrites `cash_amount` instead of accumulating (`orderItemPaymentMutationHandlers.ts:793-797`); no `paid_at` on quick-sale; invoice on 4 of 6 paths with three implementations. |
| OrderPaid | Derived by settlement recompute when due reaches 0. Payload: order id, `paid_at`, method breakdown, `shift_id`. | order_history; `transitionOrderStatus(completed)` if origin standalone (**DECISION**: keep current behavior where table orders complete at session close) | | Six writers, one logs history. |
| PaymentReverted | `revertPayment({transactionId, reason, actor})`, precondition: same shift still open (**DECISION**). Writes a negative transaction, never deletes. | settlement recompute; Invoicing: RectificativeIssued for the linked invoice; order_history | | Reached via `orders.update(paymentStatus)` and via every session recomputation (`sessionPayments.ts:909-914`); no ledger trace. |
| DiscountApplied | `applyDiscount({scope: order\|session, cents, reason, actor})`. Ledger row (transaction of type adjustment). | settlement recompute; order_history | | Six write sites, no history, adjustment allocation only when items paid (`sessionPayments.ts:496`). |
| TipRecorded | Part of PaymentRecorded payload; guest tip stops being `orders.service_fee` inside `total_amount`. | | | Guest tips are invoiced as sales and excluded from shift tips (`guestOrders.ts:366-383` vs `registerShifts.ts:120-148`). |
| **RefundIssued** | `issueRefund({transactionId or orderId, cents, method, reason, actor, external_ref?})`. Negative transaction with `shift_id` and `refunded_at`. | settlement recompute (→ refunded / partially_refunded); **Invoicing: RectificativeIssued**; Inventory: StockRestoredForOrder if fully refunded and committed (**DECISION**: restore on full refund only); order_history | Stripe refund call as an action | No transaction, no timestamp, no rectificative, no stock, no Stripe call (`orderItemPaymentMutationHandlers.ts:833-915`). |
| ItemsSettledAsInternalConsumption | Moves to Register as `InternalConsumptionRecorded` (6.4). | | | Checkout path writes consumption without stock deduction and with a weaker permission (`sessionSplitHandlers.ts:376-634`). |
| SessionClosed | `closeSession({reason, cancelUnpaid?, actor})`, single implementation. | orders with due=0 → completed; unpaid → cancelled (with restore) only if `cancelUnpaid`; members inactive; placeholders closed; table projection; activity_log | | Four divergent implementations (5.3). |
| SessionAutoClosed | Cron every N minutes, not a client hook. | as SessionClosed(reason: timeout) | | Client-invoked (`lib/hooks/use-session.ts:623`); skips member and order cleanup (`sessionLifecycleHandlers.ts:921-970`). |

### 6.3 Menu Catalog

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| ItemCreated / ItemDuplicated | `createItem`. Plan-limit check on both. | ActionCardCompleted(item) | | Duplicate skips plan limit and card (`menuItemMutationHandlers.ts:335-347`). |
| ItemPriceChanged | `changeItemPrice`. Payload: old, new (cents), vat rate. | Inventory: RecipeCostRecalculated for the item (margin) | | No margin recompute (`:156`). |
| ItemAvailabilityChanged | `setItemAvailability({available, source: manual\|auto86, reason})`. Manual change clears `auto_disabled_reason`; auto change never overrides a manual sold-out. | | public menu is reactive, nothing else | Two uncoordinated writers (`menuItemMutationHandlers.ts:159`, `stockManagement.ts:333-406`). |
| ItemDeleted | `deleteItem`. Cascades option links, recipes, image file. Order lines keep their snapshot. | Inventory: RecipeDeactivated | delete storage file | No cascade for links, recipes, image (`:184-279`). |
| OptionPriceChanged / OptionDeleted / OptionGroupDeleted | one implementation for item-level and category-level. Cents at the API edge. | cascade option_recipe_items and links | | Item-level path stores raw euros (`items.ts:502,542`) and skips recipe cleanup (`:561-583`). |
| CategoryDeleted | Precondition: no items, or explicit move target. | | | Items orphaned (`menuCategoryMutationHandlers.ts:219-300`). |
| RestaurantOrderingToggled | one writer, `settings` permission. | | | Three writers, two permission levels; not enforced server-side at order time. Rule: `placeOrder` rejects when `can_order = false` for guest origin. |
| TranslationUpdated | one upsert implementation, validates against `restaurant.supported_languages`. | | | Three implementations. |
| PreparationZoneAssigned / OperatingHoursChanged / ImageUploaded | as implemented, single writer each. | | | Two writers of `preparation_zone_id`. |

### 6.4 Register

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| ShiftOpened | `openShift`. Unique open shift per restaurant. Payload: opening cash. | order-code counter reset (Ordering listens) | | Read-then-insert (`registerShifts.ts:772-784`). |
| CashEntryRecorded / CashExitRecorded | as implemented; ledger rows only, **no cached totals on the shift**. | | | Cached totals patched inline and also recomputed (`:873, :944`, two sources of truth). |
| InternalConsumptionRecorded | `recordInternalConsumption({lines, employeeId, paidByEmployee, cents})`. Single implementation for register screen and checkout path. Respects inventory settings. | Inventory: StockDeductedForInternalConsumption (recipe + option recipes, ÷ yield); if `paidByEmployee` and cash: a PaymentRecorded of type internal | | Register path deducts, checkout path does not; neither applies option recipes or yield; employee cash never enters expected cash (`:1202-1207`). |
| XReportGenerated | append snapshot | | | Replaces prior X (`:1246-1256`). |
| ShiftClosed | `closeShift` with guards (5.5). Z snapshot = fold over the **payment ledger where `shift_id = this shift`** plus entries, exits, consumption: `expected_cash = opening + Σcash payments + Σcash entries − Σcash refunds − Σexits + Σemployee cash consumption`; `expected_card = Σcard payments + Σcard tips − Σcard refunds`. | Z row; shift closed | analytics aggregate | Recompute over `orders.created_at` in the wall-clock window, `paid_at` unused, no `shift_id` anywhere, refunds by order creation time, card refunds never reduce expected card. This is the root of the four production repair scripts. |

**DECISION (shift attribution):** a payment belongs to the shift that is open at `paid_at`. Staff cash payments require an open shift (reject otherwise). Card and guest Stripe payments with no open shift are attributed to `shift_id = null` and surfaced in the next Z as "unassigned", never silently dropped. Recommended.

### 6.5 Inventory

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| IngredientCreated | ledger row `initial_stock` for the opening quantity | cost_history initial | | Initial stock set directly, no ledger (`ingredients.ts:487`). |
| IngredientCostChanged | `changeIngredientCost({cents, reason: manual\|supplier_price\|purchase})` | cost_history; **RecipeCostRecalculated for every recipe and option recipe using it** (bounded: index by ingredient) | analytics aggregate | History written, no recalculation (`:571-608`); `recalculateCostsForIngredient` exists and has no caller. |
| IngredientBaseUnitChanged | **Forbidden** once any ledger row or recipe line exists. Offer "create new ingredient" instead. | | | Allowed, rescales nothing (`:560`). |
| IngredientDeactivated | Precondition: not referenced by an active recipe, or explicit cascade that deactivates those recipes. | RecipeDeactivated cascade | | Soft-delete without check; deduction ignores `is_active` (`:700-721`, `orderCore.ts:454`). |
| StockAdjustedManually (stock_in, waste, correction, return, stocktake) | `adjustStock({ingredientId, type, delta or newQuantity, reason, unitCostCents?, supplierId?, actor})`. One implementation. **Negative-stock policy** (**DECISION**, recommended: allow negative on automatic deductions, flag in ledger, forbid on manual): applied uniformly. `stock_in` with a unit cost updates weighted-average cost → IngredientCostChanged(purchase). | ledger; ItemAvailabilityChanged(auto86) if crossing 0 in either direction and setting on; LowStockCrossed | notification | Manual path forbids negatives while automatic paths allow (`ingredients.ts:652` vs `orderCore.ts:468`); `receiveStock/recount/recordWaste/bulkAdjust` unreachable from UI; auto-86 only inside the unreachable paths (`stockManagement.ts:513`). |
| **StockDeductedForOrder** | Policy on OrderCommitted and on OrderLineAdded/QuantityChanged after commit. Quantity = `line.quantity × recipe_qty ÷ yield_quantity`, option operations add/replace/remove applied, units in ingredient base unit. Idempotent by `(order_id, line_id, version)`. Settings gate `inventory_enabled && inventory_auto_deduct`. Failure aborts the mutation (no swallowed partial writes). | ledger rows `order_deduction` with `performed_by = system:order`; auto-86 check | | One caller, yield ignored (`orderCore.ts:444`), try/catch swallows partial failures (`:479`), three divergent copies of the algorithm. |
| **StockRestoredForOrder** | Policy on OrderCancelled (if committed), OrderDeleted (if committed), RefundIssued (full), OrderLineRemoved/QuantityChanged after commit. Reverses ledger rows by reference; idempotent. | ledger `order_cancellation`/`refund`; auto-86 re-enable check | | Only cancel and close-with-cancel restore (`orderLifecycleMutationHandlers.ts:744`, `sessionLifecycleHandlers.ts:649`); skipped if inventory was disabled meanwhile (`orderCore.ts:677`). |
| StockDeductedForInternalConsumption | Policy on InternalConsumptionRecorded; same algorithm as order deduction. | ledger | | Separate copy without options, yield, or settings gate (`registerShifts.ts:1033-1136`). |
| SupplierLinked / PreferredSupplierChanged / SupplierPriceChanged | `SupplierPriceChanged` on the preferred supplier emits IngredientCostChanged(supplier_price) (**DECISION**: automatic vs. suggested; recommended automatic with history reason). | | | Supplier price is write-only (`suppliers.ts:659-746`). |
| RecipeCreated / RecipeLineChanged / RecipeCostRecalculated / RecipeDeactivated | `createRecipe({itemId, yield, lines})` persists lines atomically. Every line change recomputes recipe **and item** cost and margin. Margin = `(net_price − cost) / net_price` where `net_price = gross_price / (1 + vat_rate)`. | items.calculated_cost, cost_margin, has_recipe | | Create-mode UI drops lines (`recipe-builder.tsx:743-760`); `updateRecipeIngredientHandler` skips item cost (`itemRecipeMutationHandlers.ts:517`); margin on gross price everywhere (`itemRecipeCore.ts:198`). |
| ItemAutoDisabled / ItemAutoReenabled | Emitted by the stock policy; realized through Menu's `setItemAvailability(source: auto86)`. | | | Dead (`stockManagement.ts:416-464`). |
| LowStockCrossed | Emitted when `current ≤ minimum` becomes true; once per crossing. | | notification (idempotent by ingredient + crossing id) | Pull-only query, no fact. |

### 6.6 Invoicing

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| **InvoiceIssued** | Policy on PaymentRecorded (one invoice per payment, single implementation `issueInvoice`). Order of writes: read series → compute number and hash → insert items → insert invoice → patch series, **no try/catch**; failure aborts the payment mutation. Lines = allocated items with per-line VAT rate (**DECISION**: add `items.vat_rate`, default restaurant rate; recommended). Totals equal `charged_cents` of the payment, tip excluded. `document_type = full` if customer NIF supplied, else `simplified`. Links: `transaction_id` on invoice, `invoice_id` on transaction. Series counter is per `(series_code, fiscal_year)` in restaurant timezone. | audit `invoice_created`; series advance | print/email | Three implementations; two swallow errors after inserting the invoice, opening a duplicate-number window (`invoiceCore.ts:299-420`, `:539-649`); quick-sale never invoices; people-split issues a synthetic single line (`sessionSplitHandlers.ts:889-903`); `fiscal_year` computed in UTC (`invoiceCore.ts:263`); no transaction link. |
| **RectificativeIssued** | Policy on RefundIssued and PaymentReverted, and a manual command with reason. Always negative amounts referencing the original; `correction` type removed until a real partial-correction model exists. | audit | | Manual only; `correction` produces a positive duplicate (`invoiceHandlers.ts:282-290`). |
| InvoiceCustomerDataAdded | see 5.6 DECISION | audit | | Patches an issued document (`:474-486`). |
| InvoicePrinted | as implemented | audit | | ok |
| CustomerRegistered / CustomerTypeChanged | `customers` gains `restaurant_id`; creation only from a guest session or a payment, never a public unauthenticated mutation; reads scoped. | | | Global table, public create without rate limit, `getById` returns any email (`customers.ts:70-88, 135-187`). |
| FiscalDataUpdated / ChainValidated / InvoicesExported | write the audit rows the validator already defines | audit | | Never written (`schemaValidators.ts:342-344`). |

### 6.7 Tenancy & Platform

| Fact | Rule | Sync policies | Async | Today |
|---|---|---|---|---|
| UserSignedUp / UserDeleted (Clerk) | Clerk route dedupes via `processed_webhook_events` like Stripe. `UserDeleted` anonymizes the user and deactivates memberships instead of hard-deleting the row. | | | No replay guard on Clerk; `user.deleted` orphans staff rows and `owner_id` (`clerkWebhook.ts:358-396`). |
| RestaurantCreated | as implemented | owner membership, cards, zones | welcome email | ok |
| StaffInvited | `inviteStaff`. Email is an **async policy** from `emit`, not a browser call. | invitation row | send email, retry | Email sent by the browser after the mutation (`lib/hooks/use-staff.ts:386-430`); no retry. |
| InvitationAccepted | one implementation for token and sign-up paths | membership | | Webhook path sets `users.role`, mutation path does not. |
| StaffPermissionsChanged / StaffDeactivated / StaffRemoved | `changeMembership`. | revoke device_sessions of that user in that restaurant; activity_log | notification | No revocation, no log (`staff.ts:479-584`). |
| SubscriptionStatusChanged | webhook → `applySubscriptionStatus`. | access projection used by `requireRestaurantAccess` (5.7) | owner email on past_due/canceled | Only client route guard reacts. |
| RestaurantSuspended / Reactivated / Archived / HardDeleted | as implemented plus: suspend records which memberships it deactivated; hard delete cascades the catalog. | audit | owner notification | Reactivate re-enables everyone; hard delete leaves catalog. |
| SupportRequestOpened / StatusChanged / Replied | as implemented; email async | events, audit, notification | email | Email from browser. |
| NotificationCreated | Only policies create notifications; `idempotency_key` required; access helper honours `is_active`. | | | Any member including inactive can create; helper ignores `is_active` (`notifications.ts:36-45`); no system producer exists. |
| RetentionRun | daily cron per table with a bounded batch and a cursor; covers notifications, security_events, processed_webhook_events, device_sessions, privacy events, telemetry. | | | One cron, unbounded collect (`platformTechnical.ts:931-952`); nine tables never cleaned. |

## 7. Cross-context policy matrix

Rows are facts, columns are consuming contexts. **S** = synchronous policy, **A** = asynchronous. Empty = no reaction.

| Fact | Ordering | Sessions/Payments | Register | Inventory | Invoicing | Menu | Tenancy/Platform |
|---|---|---|---|---|---|---|---|
| OrderPlaced | history S | open session, table projection S | | warnings S (non-blocking) | | | guest notification A |
| OrderCommitted | | | | **StockDeductedForOrder S** | | | |
| OrderLine* (post-commit) | history S | settlement S | | delta deduct/restore S | | | |
| OrderCancelled | history S | settlement, table projection S | | restore if committed S | rectificative if invoiced S | | |
| OrderDeleted | | table projection S | | restore if committed S | | | |
| PaymentRecorded | settlement → OrderPaid S | transaction + allocations S | ledger carries shift_id (no write) | commit if not committed S | **InvoiceIssued S** | | receipt A |
| OrderPaid | history, complete if standalone S | | | | | | |
| RefundIssued | history S | negative transaction S | shift_id on refund | restore if full S | **RectificativeIssued S** | | Stripe refund A |
| PaymentReverted | history S | negative transaction S | | | RectificativeIssued S | | |
| DiscountApplied | history S | adjustment row, settlement S | | | | | |
| SessionClosed | complete/cancel orders S | members, placeholders, table S | | via OrderCancelled | | | activity_log S |
| ShiftOpened | code counter reset S | | shift row S | | | | |
| InternalConsumptionRecorded | | | ledger S | deduct S | | | |
| ShiftClosed | | | Z snapshot S | | | | analytics A |
| StockAdjusted* (any) | | | | ledger S | | ItemAvailabilityChanged(auto86) S | low-stock notification A |
| IngredientCostChanged | | | | RecipeCostRecalculated S | | items.cost_margin S | |
| ItemPriceChanged | | | | RecipeCostRecalculated S | | | |
| ItemDeleted | | | | RecipeDeactivated S | | cascades S | file delete A |
| ItemAvailabilityChanged | placeOrder rejects unavailable (read) | | | | | | |
| SubscriptionStatusChanged | | | | | | | access projection S, email A |
| StaffDeactivated | | | | | | | device_sessions revoked S, notification A |
| RestaurantSuspended | | close sessions? (**DECISION**) | close shift? (**DECISION**) | | | | audit S, email A |

## 8. Invariants glossary

- **Money**: integer cents everywhere in Convex. Euros exist only in UI inputs and are converted at the API edge (today `items.ts:502,542` stores raw euros for item-level options). Rounding is per line, and header totals are the sum of rounded lines (today VAT is rounded separately on lines and header, `invoiceCore.ts:139-147, 369-384`).
- **VAT**: prices are gross (IVA included). `net = gross / (1 + rate)`. Rate lives on the item (`items.vat_rate`, default `restaurants.default_vat_rate`), snapshotted onto order lines and invoice lines. Margin and food-cost use net price.
- **Quantities**: recipe lines are expressed in the ingredient's `base_unit`; per-serving quantity = `line_qty / yield_quantity`. Stored as floats but rounded to 6 decimals on every write to stop drift. `base_unit` is immutable after first use.
- **Time**: `occurred_at` is UTC epoch ms. Business-day and fiscal-year boundaries use the restaurant timezone via `convex/lib/timezone.ts`. `paid_at` is the settlement instant, and attribution (shift, Z, analytics) uses `paid_at`, never `created_at`.
- **Actor**: `user:<id>`, `guest:<session_id>`, `system:<webhook|cron|policy>`. Never null.
- **Tenant**: every table row carries `restaurant_id` (today `customers` does not), and every query on a tenant table is bounded by an index that starts with `restaurant_id` and includes the date or status field being filtered. `.collect()` on a tenant ledger without a range is forbidden.
- **Idempotency**: webhooks dedupe via `processed_webhook_events` (Clerk included); facts with natural keys dedupe before emit; ledger writes carry `event_id`.

## 9. Decisions required

| # | Question | Recommendation |
|---|---|---|
| D1 | When is stock committed? | On OrderCommitted = first of preparing / ready / completed / paid. Restaurants that never bump tickets still deduct at payment. |
| D2 | Negative stock | Allowed on automatic deductions (flagged in ledger, drives an "uncounted" alert), forbidden on manual adjustments. |
| D3 | Shift attribution for payments with no open shift | Reject staff cash; allow card and Stripe with `shift_id = null`, shown as "unassigned" in the next Z. |
| D4 | Refund and stock | **Revised in step 2:** a refund is money-only by default, because refunded food was usually served. The refund command takes an optional `restock` flag for the case where the dish was never made; only then does stock come back. |
| D5 | Invoice per payment vs per order | Per payment (matches Spanish simplified-invoice practice for split bills). Quick-sale gets an invoice like every other payment. |
| D6 | Adding customer NIF after issuance | Rectificative + new full invoice, not an in-place patch. |
| D7 | Per-item VAT rate | Add `items.vat_rate` now; default to restaurant rate; required for correct margins and for 10% vs 21% lines. |
| D8 | Supplier price → ingredient cost | Automatic when the preferred supplier's price changes; history reason `supplier_price`. |
| D9 | `past_due` access | Allowed with a banner for 7 days, then blocked, enforced in Convex. |
| D10 | Table orders completing on payment | Keep: table orders complete at session close; standalone orders complete on payment. |
| D11 | Suspending a restaurant with open shift/sessions | Force-close sessions and shift with reason `suspended`, so no dangling state. |
| D12 | Guest card payments: capture model | Today intents are created with `capture_method: manual` (`app/api/stripe/create-payment-intent/route.ts:133`, `-orders/route.ts:123`) and **no code ever captures**; the register hook `useCapturePayment` is a stub that throws (`lib/hooks/use-orders.ts:679-696`). Guest card payments therefore never reach `payment_intent.succeeded` unless captured by hand in Stripe. Recommended: automatic capture, with `PaymentRecorded` emitted from the webhook and the order accepted on payment. Manual capture only if you want "waiter confirms before charging", in which case `capturePayment` becomes a real command. |
| D13 | Business-day boundary for analytics | Shifts define the register day, but analytics groups by calendar day in the restaurant timezone. Add `restaurants.business_day_start_hour` (default 06:00) so late-night sales group with the previous day, matching how the gestor sheet was built. |

## 11. Enforcement

- **Lint (ESLint custom rule)**: `ctx.db.patch` / `ctx.db.insert` / `ctx.db.delete` on tables listed in section 3 is allowed only inside `convex/lib/domain/<owning-context>/`. Status fields (`orders.status`, `orders.payment_status`, `table_sessions.status`, `restaurant_tables.status`, `register_shifts.status`, `items.is_available`) may only be written by their application service.
- **Tests**: `convex-test` suites that execute the real application services, one per fact, asserting the sync policies ran (ledger rows exist, projections updated) and the async ones were scheduled. The existing inventory tests re-implement logic locally and execute no production code; they are replaced.
- **Contract test**: for each row of section 7, a test that emits the fact and checks every marked cell.
- **Docs**: this file is the source of truth. `docs/INVENTORY_*.md`, `docs/INVOICING_SYSTEM.md` and the other stale design docs are deleted or reduced to a pointer here.

## 12. Performance budget

The structure in section 2 adds no round trips: an application service is a function call inside the same mutation, `emit` is a loop, and the only new write is one small `domain_events` insert per fact. Latency is decided by which policies run synchronously on the hot paths, and this section makes that decision explicit.

**Hot mutations** (POS-facing): `placeOrder`, `changeOrderLines`, `transitionOrderStatus` (kitchen bump), `recordPayment` (quick-sale and checkout).

**Rules**
- Synchronous policies on a hot path must be bounded by ticket size (lines × ingredients), never by restaurant history. No `.collect()` on a ledger inside a hot path.
- Reads inside a policy are issued in parallel (`Promise.all` over `ctx.db.get`) and recipes are fetched with one indexed query per line, not one per ingredient.
- The payment path patches only: the transaction, allocations, touched order lines, touched ingredient documents, the invoice series document. It never patches the restaurant or the shift document (contention).
- Everything not required to be atomic with the fact is asynchronous: notifications, emails, analytics aggregates, low-stock alerts, Stripe refund calls, file deletes.
- Escape hatch: if a synchronous policy exceeds budget, it moves behind `ctx.scheduler.runAfter(0, ...)` with idempotency by event id. No screen changes.

**Budget** (to be measured before migration step 1 with `pnpm stress:smoke` and the POS telemetry tables, then enforced per step):

| Mutation | Baseline p95 (measure) | Allowed after refactor |
|---|---|---|
| placeOrder, 10 lines | TBD | baseline + 10% |
| transitionOrderStatus → preparing | TBD | baseline (deduction already runs here) |
| recordPayment quick-sale, 10 lines | TBD | baseline + deduction + invoice, target ≤ 2× baseline |
| recordPayment checkout, 3 orders | TBD | baseline (already invoices) + deduction |
| closeShift | TBD (scans all orders today) | must drop: ledger fold by `shift_id` |

**Client budget (POS tablets, old Android).** Sentry and PostHog were removed from the POS client because their SDKs cost memory and latency on the devices restaurants actually use. Everything in this spec is server-side; the following rules keep it that way:

- No new client dependency of any kind for observability, events or state. Facts, policies, `domain_events` and `policy_failures` exist only inside Convex functions. Policy failures are logged with `console.error` (visible in the Convex dashboard) and written to the `policy_failures` table. No client SDK is added or re-added for this.
- Register screens keep their current `useQuery` count or lower. No screen subscribes to `domain_events`, ledgers, or `policy_failures`. The register reads projections (settlement fields on the order, table status, shift snapshot), which are smaller than today's recomputed summaries.
- Payload diet: query results return one casing of each field (today several return snake_case and camelCase copies), no unused fields, and lists on POS screens are bounded (`.take`/pagination).
- Hooks lose logic, not gain it: sequencing, retries and sleeps move to the server. Client bundle size for the dashboard route group is measured with `next build` output before step 1 and must not grow.

**Client bundle baseline** (`next build`, First Load JS, gzip as reported by Next; measured 2026-09-19 on `main` vs `domain/step-1-foundation` after removing the Sentry client SDK, PostHog and the consent banner):

| Route | Before | After | Ceiling from here |
|---|---|---|---|
| Shared by all routes | 230 kB | 111 kB | 111 kB |
| /dashboard/register (POS) | 467 kB | 344 kB | 344 kB |
| /dashboard | 405 kB | 285 kB | 285 kB |
| /[slug]/menu (guest) | 414 kB | 236 kB | 236 kB |

After the November 2026 cleanup the shared bundle is 114 kB (framework security updates) and the register 311 kB; those are the ceilings from here.

No later step may exceed the "after" column. Re-measure with `pnpm build:app` and compare the route table.

**Expected savings**: Z/X reports and reports pages stop scanning restaurant history; session summary recompute leaves create/edit paths; duplicate writes (cached shift totals, three invoice implementations, 14 table-status writers) disappear; every remaining range query goes through an index (section 8, Tenant invariant).
