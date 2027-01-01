# Upcoming Release Reservations

The feature retains the `/reservations` route. The sidebar and page heading use
Upcoming Release Reservations.

## Employee Requests

Employees open an existing request and choose Cancel request. A confirmation
is required. Cancellation marks the requested products as canceled, retaining
quantities and history. Employees cannot cancel another person's request or a
request containing collected products. When every product is canceled, the
employee editor is read-only; an admin can reactivate individual products.

## Reservation Queue

The default hierarchy is game, release, product, then employees in product-request
time order. Existing game priorities and alternative release sorting remain.
Editing a request preserves existing quantities, statuses, and product-request
timestamps so it does not lose its place in line. New products get new timestamps.

Each employee has one product-status control. Expanding the employee row reveals
only email and notes. There is no separate request status in the UI or database;
employee badges are derived summaries of the product statuses (Mixed when they
differ). Canceled products are hidden by default and can be shown as history.
Empty releases remain a minimal row.
Mobile has a Jump to selector, wrapping names, and touch-sized status controls.

## Archived Releases

Admins can delete an archived release from its editor. The final confirmation
requires the exact word DELETE. Deletion removes the release, its products, and
all related reservations. Active releases must be archived first. Admin access,
archive state, and the confirmation word are enforced in the database too.

## Deployment and Tests

Apply migrations `20261221001600` through `20261221001800` when deploying these
changes. Migration 18 removes `reservations.status` without changing existing
product statuses. Deploy the updated frontend with that migration and refresh
older clients. These migrations were applied to the local database only.

Unit/component coverage is in the reservation service, queue grouping, queue
release, and confirmation-dialog tests. `tests/reservation-actions.integration.sql`
checks ownership, collected-product protection, admin permissions, exact typed
confirmation, and cascading deletion in a rollback-only transaction. The browser
journeys in `e2e/reservations.spec.ts` exercise desktop and mobile with disposable
local accounts, including saved status changes, cancellation, and archive deletion.
