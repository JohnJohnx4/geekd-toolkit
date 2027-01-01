# Unit and Component Test Inventory

Generated from the latest passing Vitest JSON report. This lists every test case, including expanded parameterized cases. Database tests and real-browser journeys are documented separately in [Buy Test Coverage](buy-test-coverage.md).

Verified: **246 passed; 0 failed; 0 skipped/pending**.

## [src/appTheme.test.ts](../src/appTheme.test.ts)

- shared workspace theme uses neutral light surfaces with a restrained accent (passed)
- shared workspace theme keeps text and the primary action readable on light surfaces (passed)
- shared workspace theme keeps printed sheets on a separate light theme (passed)

## [src/components/BuyActivityHistory.test.tsx](../src/components/BuyActivityHistory.test.tsx)

- buy activity history shows payout, percentage, and net prepared cash changes for a quick adjustment (passed)
- buy activity history loads related actions, paginates, and hides sensitive values in change details (passed)
- buy activity history loads compact history only when opened and supports retry after failure (passed)
- buy activity history refreshes after a saved action and ignores responses from a previous buy (passed)

## [src/components/BuyCashLogLinks.test.tsx](../src/components/BuyCashLogLinks.test.tsx)

- individual cash log links lists every withdrawal and return and opens its exact entry (passed)
- individual cash log links prevents navigation while buy edits are unsaved (passed)
- individual cash log links supports retry if ledger entries cannot be loaded (passed)

## [src/components/BuyContactDialog.test.tsx](../src/components/BuyContactDialog.test.tsx)

- contact confirmation records the selected outcome: Customer answered (passed)
- contact confirmation records the selected outcome: Left a message (passed)
- contact confirmation records the selected outcome: No answer; no message left (passed)
- contact confirmation keeps API failures in the dialog and permits a retry without losing the selection (passed)
- contact confirmation locks confirmation and dismissal while saving (passed)
- contact confirmation does not save when cancelled (passed)

## [src/components/BuyOfferFields.test.tsx](../src/components/BuyOfferFields.test.tsx)

- separate singles and bulk offers totals separate per-card lots and applies presets only to their own row (passed)
- separate singles and bulk offers defaults unpriced categories to 60% and applies that rate when a market value is entered (passed)
- separate singles and bulk offers applies all quick presets independently and highlights the selected percentage (passed)
- separate singles and bulk offers adjusts each percentage by one point without changing the other category (passed)
- separate singles and bulk offers keeps percentage controls disabled for read-only buys and prevents negative rates (passed)
- separate singles and bulk offers groups Singles and Bulk into separate columns with vertically stacked fields (passed)
- separate singles and bulk offers totals both categories using the weighted overall percentage (passed)
- separate singles and bulk offers applies each percentage only to its own category and supports cash-driven edits (passed)
- separate singles and bulk offers preserves independent rates when market values change (passed)
- separate singles and bulk offers handles zero values and applies a percentage entered before the market value (passed)
- separate singles and bulk offers calculates a per-card bulk offer without rounding fractional-cent rates early (passed)
- separate singles and bulk offers retains per-card drafts when switching modes and converts back to a percentage (passed)

## [src/components/BuyParticipants.test.tsx](../src/components/BuyParticipants.test.tsx)

- people involved in a buy shows all returned people, independently of history pagination (passed)
- people involved in a buy supports retry without treating an error as an empty list (passed)
- people involved in a buy does not show a previous buy's people when a slow response arrives (passed)

## [src/components/BuyStatusIndicator.test.tsx](../src/components/BuyStatusIndicator.test.tsx)

- buy status indicator explains 'Not Started' in a clearly labelled status panel (passed)
- buy status indicator explains 'In Progress' in a clearly labelled status panel (passed)
- buy status indicator explains 'Needs Cash / Check' in a clearly labelled status panel (passed)
- buy status indicator explains 'Ready for Pickup' in a clearly labelled status panel (passed)
- buy status indicator explains 'Completed' in a clearly labelled status panel (passed)
- buy status indicator explains 'Cancelled' in a clearly labelled status panel (passed)
- buy status indicator marks pricing as the current step without implying a percentage of time (passed)
- buy status indicator shows an unstarted buy at Buy Accepted without a Not Started segment (passed)
- buy status indicator shows Buy Accepted as the intake milestone and identifies the intake employee (passed)
- buy status indicator shows cancellation as stopped rather than completed progress (passed)

## [src/components/BuyWorkflowActions.test.tsx](../src/components/BuyWorkflowActions.test.tsx)

- contextual buy actions offers a confirmed return instead of another cash pull when cash is linked (passed)
- contextual buy actions opens linked cash entries from a completed buy (passed)
- contextual buy actions keeps cash history accessible after funds have been returned (passed)
- contextual buy actions uses the original intake staff rather than the currently logged-in supervisor (passed)
- contextual buy actions lets a supervisor prepare safe cash directly from a priced buy (passed)
- contextual buy actions requires a reason and records the expected state when reopening (passed)
- contextual buy actions does not expose safe preparation or reopening to retail staff (passed)
- contextual buy actions keeps history collapsed until selected from the menu (passed)
- contextual buy actions preserves contact actions and cancellation confirmation in the menu (passed)
- contextual buy actions allows reading logs with unsaved changes but disables actions that would change the buy (passed)

## [src/components/BuyWorkflowSettings.test.tsx](../src/components/BuyWorkflowSettings.test.tsx)

- shared admin queue settings loads persisted settings rather than replacing them with defaults (passed)
- shared admin queue settings rejects invalid warning day thresholds: 0 (passed)
- shared admin queue settings rejects invalid warning day thresholds: -1 (passed)
- shared admin queue settings rejects invalid warning day thresholds: 3.5 (passed)
- shared admin queue settings rejects invalid warning day thresholds: 366 (passed)
- shared admin queue settings rejects invalid warning day thresholds: 7 (passed)
- shared admin queue settings persists all three settings and reports save errors without discarding the draft (passed)
- shared admin queue settings never allows defaults to be saved after a failed load (passed)

## [src/components/LootBuyLogCard.test.tsx](../src/components/LootBuyLogCard.test.tsx)

- buy log reference cards shows a compact summary with unique game tags and working edit and contact actions (passed)
- buy log reference cards preserves the supervisor offer restriction and hides contact actions for final buys (passed)
- buy log reference cards offers Start Buy rather than Edit for unstarted buys, including the action menu (passed)
- buy log reference cards opens contextual actions during payment/pickup (ready: false) (passed)
- buy log reference cards opens contextual actions during payment/pickup (ready: true) (passed)

## [src/components/LootBuyPhotos.test.tsx](../src/components/LootBuyPhotos.test.tsx)

- buy photo viewer loads a thumbnail first and requests the inspection image only when opened (passed)
- buy photo viewer reports private photo errors instead of exposing a public URL (passed)
- buy photo viewer closes the inspector and drops old photos when a different buy is shown (passed)
- buy photo viewer shows an edge-to-edge banner and keeps additional photos inspectable (passed)

## [src/components/LootPaymentDialog.test.tsx](../src/components/LootPaymentDialog.test.tsx)

- payment preparation and collection explains the additional cash entry before an increased pickup is confirmed (passed)
- payment preparation and collection updates the additional cash notice and hides it when the increase is removed (passed)
- payment preparation and collection rounds cash during prepare down without a second dialog (passed)
- payment preparation and collection rounds cash during prepare up without a second dialog (passed)
- payment preparation and collection rounds cash during complete down without a second dialog (passed)
- payment preparation and collection rounds cash during complete up without a second dialog (passed)
- payment preparation and collection updates the payout directly when cash is edited and saves only on confirmation (passed)
- payment preparation and collection requires cash-return confirmation and resets confirmations when cash changes (passed)
- payment preparation and collection keeps linked checks fixed when cash changes (passed)
- payment preparation and collection shows a save failure inside the main dialog and retains the edited cash for retry (passed)
- payment preparation and collection hides approval for payouts that do not require it, including the exact threshold (passed)
- payment preparation and collection uses configured approval requirements, then hides approval after success (passed)
- payment preparation and collection hides approval for an already approved payout (passed)
- payment preparation and collection checks approval again when the saved offer changes (passed)
- payment preparation and collection explains required approval without showing a button to an unauthorized employee (passed)
- payment preparation and collection blocks payment when approval status fails and allows retrying (passed)
- payment preparation and collection defaults a $500 buy to check rather than cash (passed)
- payment preparation and collection prepares cash without completing customer pickup (passed)
- payment preparation and collection shows only cash fields for cash and check fields for check (passed)
- payment preparation and collection prepares an explicitly entered mixed payout (passed)
- payment preparation and collection clears unsubmitted check details when switching back to cash (passed)
- payment preparation and collection preserves recorded cash and checks and disables incompatible payment methods (passed)
- payment preparation and collection requires handover confirmation and reuses the already prepared cash (passed)
- payment preparation and collection blocks another payment on a reopened buy with already-collected funds (passed)

## [src/components/NumericTextField.test.tsx](../src/components/NumericTextField.test.tsx)

- numeric placeholders and keypads shows zero as an empty placeholder without a leading zero when typing (passed)
- numeric placeholders and keypads allows decimals beginning with zero (passed)
- numeric placeholders and keypads keeps an explicitly typed zero until blur and permits clearing it again (passed)
- numeric placeholders and keypads preserves saved nonzero values and caller input constraints (passed)
- numeric placeholders and keypads does not change text fields or multiline inputs (passed)

## [src/components/ReservationActionDialogs.test.tsx](../src/components/ReservationActionDialogs.test.tsx)

- reservation confirmation dialogs requires the exact word DELETE before permanently deleting an archived release (passed)
- reservation confirmation dialogs keeps a request without calling the cancellation API (passed)
- reservation confirmation dialogs cancels an employee request only after confirmation (passed)
- reservation confirmation dialogs keeps errors in the modal and preserves the typed confirmation for retry (passed)
- reservation confirmation dialogs locks submission and dismissal while saving (passed)

## [src/components/ReservationQueueRelease.test.tsx](../src/components/ReservationQueueRelease.test.tsx)

- mobile product-first queue release renders release, product, and employee headings with quantities, without repeating product names per employee (passed)
- mobile product-first queue release updates one employee product status from an accessible control (passed)
- mobile product-first queue release reveals email and notes but retains exactly one status control when expanded (passed)
- mobile product-first queue release shows status-save errors at the affected employee row (passed)
- mobile product-first queue release keeps empty releases thin and allows canceled products to be managed from the sole status control (passed)

## [src/forms/buyEditForm.test.ts](../src/forms/buyEditForm.test.ts)

- buy edit form model normalizes harmless formatting when comparing forms (passed)
- buy edit form model validates counts, categories, dirty state, and completion separately (passed)
- buy edit form model preserves unchanged selections and converts blank optional fields (passed)
- buy edit form model marks completed pricing without carrying payment or acceptance flags forward (passed)

## [src/forms/buyPaymentForm.test.ts](../src/forms/buyPaymentForm.test.ts)

- buy payment validation requires new approval on a flagged card even when the adjusted payout is below threshold (passed)
- buy payment validation allows an inline payout reduction only with adjustment permission and physical return confirmation (passed)
- buy payment validation rechecks authorization for the adjusted payout instead of reusing approval of the old amount (passed)
- buy payment validation can round away the last cash cents while preserving a linked check (passed)
- buy payment validation allows partial preparation but requires an exact confirmed handover (passed)
- buy payment validation rejects invalid or unsafe payment state: {"approval":null} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"paymentsLoaded":false} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"reconciliationRequired":true} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"cash":""} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"cash":"NaN"} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"cash":"101"} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"preparedCash":61} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"approval":{"threshold":50,"required":true,"approved":false,"can_approve":true}} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"method":"mixed"} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"checks":[{"check_number":"","amount":"10"}]} (passed)
- buy payment validation rejects invalid or unsafe payment state: {"existing":[{"check_number":"1","amount":10}],"checks":[{"check_number":" 1 ","amount":"10"}]} (passed)

## [src/layout/AppLayout.test.tsx](../src/layout/AppLayout.test.tsx)

- route-preserving access screens opens the account from the app bar and keeps logout in account options (passed)
- route-preserving access screens shows sign-in at the base route without redirecting to the portal (passed)
- route-preserving access screens keeps the employee route and shows sign-in when the session ends (passed)
- route-preserving access screens blocks non-employees without navigating until they choose the portal (passed)
- route-preserving access screens still allows an intentional visit to the customer portal (passed)
- route-preserving access screens aligns section headings and preserves scroll when navigating within the same section (passed)

## [src/pages/buyEditReason.test.ts](../src/pages/buyEditReason.test.ts)

- optional buy edit reasons saves an edit with reason "" (passed)
- optional buy edit reasons saves an edit with reason "   " (passed)
- optional buy edit reasons saves an edit with reason " Corrected phone " (passed)

## [src/pages/buyHistoryApi.test.ts](../src/pages/buyHistoryApi.test.ts)

- buy history API filters scopes an individual cash log entry to both its ID and its buy (passed)
- buy history API filters filters linked cash entries on the server and leaves the global log unfiltered (passed)
- buy history API filters includes the buy and general customer actions, but not other buys from the same customer (passed)
- buy history API filters uses a direct buy filter when a customer is not provided (passed)

## [src/pages/LootAwaitingPickupPage.test.tsx](../src/pages/LootAwaitingPickupPage.test.tsx)

- separate payment and pickup queues shows only the payment queue and moves a funded buy out after marking it ready (passed)
- separate payment and pickup queues shows funded buys in Ready for Pickup, including customers not yet contacted (passed)

## [src/pages/LootBuyDetailPage.test.tsx](../src/pages/LootBuyDetailPage.test.tsx)

- buy opened from cash log loads the exact buy and returns to its linked cash log (passed)
- buy opened from cash log shows a retry when the buy cannot be loaded (passed)

## [src/pages/LootBuyLogActions.test.tsx](../src/pages/LootBuyLogActions.test.tsx)

- buy stage entry points opens the requested buy in the In Progress modal even outside the loaded list (passed)
- buy stage entry points starts an unstarted buy before opening it (cards) (passed)
- buy stage entry points starts an unstarted buy before opening it (table) (passed)
- buy stage entry points opens contextual buy actions from a needs_payment table row (passed)
- buy stage entry points opens contextual buy actions from a ready_for_pickup table row (passed)

## [src/pages/LootBuyLogPage.test.tsx](../src/pages/LootBuyLogPage.test.tsx)

- working on an in-progress buy shows editable manual totals without the removed card calculator (passed)
- working on an in-progress buy loads, edits, and includes intake fields in the change summary and save (passed)
- working on an in-progress buy saves progress without asking for an edit reason and keeps the audit call (passed)
- working on an in-progress buy keeps completed buys read-only until reopened (passed)
- working on an in-progress buy saves current pricing and explicitly completes it without marking cash ready (passed)
- working on an in-progress buy requires pricing totals before completing (passed)
- working on an in-progress buy uses the intake checklist and saves structured Buy Type selections (passed)
- working on an in-progress buy saves pricing and opens payment preparation without returning to the queue (passed)

## [src/pages/LootCustomerPortalPage.test.tsx](../src/pages/LootCustomerPortalPage.test.tsx)

- Unified customer portal shows the same email sign-in for customers and employees (passed)
- Unified customer portal starts Google sign-in without exposing history (passed)
- Unified customer portal completes a Google callback and routes an employee (passed)
- Unified customer portal explains unlinked history and avoids an unsupported time estimate (passed)
- Unified customer portal routes employee password login to employee tools (passed)
- Unified customer portal hides previous portal data while refreshing (passed)

## [src/pages/LootDashboardPage.test.tsx](../src/pages/LootDashboardPage.test.tsx)

- buy queue intake shortcut opens intake even when there are no buys to start (passed)

## [src/pages/LootInProgressPage.test.tsx](../src/pages/LootInProgressPage.test.tsx)

- In Progress modal navigation opens the selected buy and clears its URL selection on close (passed)
- In Progress modal navigation redirects saved workspace links to the shared In Progress modal (passed)

## [src/pages/LootLegacyRedirectPage.test.tsx](../src/pages/LootLegacyRedirectPage.test.tsx)

- LootLegacyRedirectPage redirects old loot tracker routes to the toolkit dashboard (passed)

## [src/pages/LootNewBuyEntryPage.test.tsx](../src/pages/LootNewBuyEntryPage.test.tsx)

- buy intake product selection autofills an existing customer from their phone number and requires supervisor verification (passed)
- buy intake product selection offers new-customer registration when a phone lookup has no match (passed)
- buy intake product selection reports lookup failures without creating a customer or buy (passed)
- buy intake product selection retries failed photo saving using the existing buy ID, not a second buy (passed)
- buy intake product selection saves intake without a card count and preserves the container (passed)
- buy intake product selection uses two product columns with full-width game headings (passed)
- buy intake product selection preserves keyboard selection across the two columns (passed)

## [src/pages/LootSafeCashLogPage.test.tsx](../src/pages/LootSafeCashLogPage.test.tsx)

- linked safe cash entries loads an individual entry scoped to its buy (passed)
- linked safe cash entries opens the exact linked buy and does not offer deletion of linked payments (passed)
- linked safe cash entries loads only the selected buy and reloads when the selected buy changes (passed)
- linked safe cash entries shows the expected opening and current totals across cash and coins (passed)
- linked safe cash entries records a show bank deposit as money leaving show cash (passed)
- linked safe cash entries counts bills and loose coins without posting a cash movement (passed)
- linked safe cash entries uses the value per roll when counting the safe coin roll inventory (passed)
- linked safe cash entries limits roll withdrawals to safe stock and sends them to the register (passed)

## [src/pages/OnTheSpotEntryPage.test.tsx](../src/pages/OnTheSpotEntryPage.test.tsx)

- on-the-spot completed entries requires a matched payment and confirmation before saving through the atomic endpoint (passed)
- on-the-spot completed entries does not expose completed-entry submission to ordinary employees (passed)

## [src/pages/RegisterCashPage.test.tsx](../src/pages/RegisterCashPage.test.tsx)

- Lead register wizard finds a $300 float only from bills actually present (passed)
- Lead register wizard compares the opening count with the previous close and saves it (passed)
- Lead register wizard holds $300 plus change in each till and confirms the remaining safe drop (passed)
- Lead register wizard lets a manager record the bank reference for a pending safe drop (passed)
- supports touch-sized increments, saves a draft, and clears only the selected till (passed)

## [src/services/supabase/buys.test.ts](../src/services/supabase/buys.test.ts)

- buy queue pagination loads beyond 250 buys so older records are not silently omitted (passed)
- buy queue pagination deduplicates records that move between pages (passed)
- buy queue pagination fetches a terminating empty page when the result is exactly one full page (passed)
- buy queue pagination does not return a silently incomplete queue when a later page fails (passed)

## [src/services/supabase/client.test.ts](../src/services/supabase/client.test.ts)

- shared Supabase transport does not grant an employee role from a reservations record alone (passed)
- shared Supabase transport shares one rotating refresh request across active screens (passed)
- shared Supabase transport loads customers past the old 500 record limit (passed)
- shared Supabase transport uses the same live access token for requests across domain modules (passed)

## [src/services/supabase/photos.test.ts](../src/services/supabase/photos.test.ts)

- private photo persistence and retries uploads both JPEGs before attaching the photo record with stable paths (passed)
- private photo persistence and retries does not create metadata if upload 0 fails, and safely retries the same paths (passed)
- private photo persistence and retries does not create metadata if upload 1 fails, and safely retries the same paths (passed)
- private photo persistence and retries skips already attached photos rather than uploading or inserting twice (passed)
- private photo persistence and retries can retry a database-record failure after the objects were uploaded (passed)
- private photo persistence and retries uses expiring private signed URLs and rejects a signing failure (passed)

## [src/services/supabase/reservations.test.ts](../src/services/supabase/reservations.test.ts)

- reservation product quantities sends cancellation through the atomic ownership-checked endpoint (passed)
- reservation product quantities passes typed confirmation to the archive-only deletion endpoint (passed)
- reservation product quantities automatically requests two of each new Union Arena product for John (passed)
- reservation product quantities keeps the default one-product requests for Linda and Nicole (passed)
- reservation product quantities does not duplicate an automatic product that is already requested (passed)
- reservation product quantities preserves existing quantity and status when editing a reservation (passed)

## [src/utils/buyItemCount.test.ts](../src/utils/buyItemCount.test.ts)

- intake item counts accepts optional or positive whole counts: "" (passed)
- intake item counts accepts optional or positive whole counts: " " (passed)
- intake item counts accepts optional or positive whole counts: "1" (passed)
- intake item counts accepts optional or positive whole counts: "12" (passed)
- intake item counts accepts optional or positive whole counts: "1000" (passed)
- intake item counts accepts optional or positive whole counts: "2147483647" (passed)
- intake item counts rejects invalid counts: "0" (passed)
- intake item counts rejects invalid counts: "-1" (passed)
- intake item counts rejects invalid counts: "1.5" (passed)
- intake item counts rejects invalid counts: "abc" (passed)
- intake item counts rejects invalid counts: "Infinity" (passed)
- intake item counts rejects invalid counts: "2147483648" (passed)

## [src/utils/buyPhotos.test.ts](../src/utils/buyPhotos.test.ts)

- buy photo processing releases the temporary object URL when an image cannot be decoded (passed)
- buy photo processing produces two JPEG versions with the reference app compression settings (passed)
- buy photo processing fits landscape photos without changing the aspect ratio (passed)
- buy photo processing fits portrait thumbnails (passed)
- buy photo processing does not upscale small images or produce zero-sized dimensions (passed)
- buy photo processing rejects unsupported images and oversized uploads before decoding (passed)

## [src/utils/buyQueue.test.ts](../src/utils/buyQueue.test.ts)

- buy queue grouping honors custom timing and changes priority only after the precise threshold (passed)
- buy queue grouping does not claim another employee's work when the current account has no staff ID (passed)
- buy queue grouping uses stable ties and leaves completed and cancelled buys out of operational priority groups (passed)
- buy queue grouping sorts new entries by submission time rather than the transaction date (passed)
- buy queue grouping prioritizes severe and aging entries and respects exact day boundaries (passed)
- buy queue grouping shows your work before other supervisors and does not mutate the list (passed)
- buy queue grouping distinguishes unanswered calls, old contact, and unknown legacy timestamps (passed)

## [src/utils/buyStages.test.ts](../src/utils/buyStages.test.ts)

- buy log stages orders the six workflow stages (passed)
- buy log stages keeps unstarted and actively priced buys separate (passed)
- buy log stages waits for payment readiness even after the customer is contacted (passed)
- buy log stages keeps finalized and declined buys in Completed regardless of stale workflow flags (passed)

## [src/utils/reservationQueue.test.ts](../src/utils/reservationQueue.test.ts)

- product-first reservation queue groups employees under each product instead of repeating products for each employee (passed)
- product-first reservation queue uses product request timestamps for first-come ordering, not names or original release request time (passed)
- product-first reservation queue excludes canceled products by default, retaining them when requested (passed)
- product-first reservation queue ignores legacy request-level status when a product is still pending (passed)
- product-first reservation queue derives summaries only from product statuses (passed)
- product-first reservation queue sorts dated products first, then display order, without mutating the input (passed)
- product-first reservation queue retains requests for archived products and defaults legacy quantities to one (passed)
- product-first reservation queue ignores unrelated and unrequested products and keeps deterministic timestamp ties (passed)
