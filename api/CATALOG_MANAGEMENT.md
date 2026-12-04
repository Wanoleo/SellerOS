# Product catalog management

All routes use bearer authentication and seller membership. Permissions:

| Route under /sellers/{sid} | Permission and result |
|---|---|
| POST /products | Existing owner/staff creation; optional low_stock_threshold |
| GET /products | Inventory page, including labeled archived products |
| GET /products/{pid} | One current product, including archived records |
| PUT /products/{pid} | Human owner only; versioned metadata/stock update |
| DELETE /products/{pid} | Human owner only; archive and return updated product |

PUT and DELETE require Idempotency-Key. PUT replaces editable catalog fields:

```json
{
  "expected_version": 1,
  "name": "Synthetic box",
  "price_paisa": 600000,
  "floor_price_paisa": 550000,
  "stock": 5,
  "low_stock_threshold": 2,
  "archived": false
}
```

low_stock_threshold defaults to 3 when omitted, including during PUT. archived is
mandatory in PUT so restoration is explicit. DELETE body is {"expected_version": N}
and returns 200 with the archived record/new version. Repeating an accepted request
with its original key returns the original result; changed payload conflicts.
PUT with archived=false restores an archived product with an explicit version and
complete editable metadata. There is no public hard-delete operation.

All numeric fields are bounded strict integers, with money in paisa. Threshold is
nonnegative; booleans/floats are rejected as counts. floor_price_paisa must not
exceed price_paisa. Clients cannot set reserved, ID or version. Stock updates
retain the existing reservation count and require stock >= reserved. Archiving
requires reserved=0; otherwise 409/reservation_exists. Product version changes
when stock is reserved/released, so refresh on stale_version.

Owner policy: this initial implementation treats editing existing catalog pricing,
floors, stock and archive status as owner-controlled. Background jobs cannot perform
these edits even while acting under an owner membership. Initial create permissions
retain the existing contract. Runtime AI tools must not expose catalog mutation;
sales tools use server prices and existing order confirmation guards.

Archived products remain in inventory/detail reads for history and restoration.
New order confirmation rejects archived SKUs. Old order item prices remain their
original snapshot when catalog prices change. Stock/price edits and archive/restore
transitions are audited and commit with version/idempotency checks. No reservation,
floor-price or stock invariant is bypassed by an update or concurrent order.

Responses now add low_stock_threshold, archived, available_stock and low_stock.
available_stock is unreserved physical stock (stock - reserved), including on an
archived record. archived controls orderability. low_stock is true only for active
products when available_stock <= low_stock_threshold. The backend computes both;
frontends should render the supplied values and show archive status explicitly.

Legacy stored products decode with threshold 3 and archived=false. Create requests
using the default threshold preserve the earlier persisted request hash; explicit
nondefault thresholds participate in the hash. No migration or filtering on
missing legacy fields is required. Regenerate frontend clients from openapi.json.
Photos, variants and the sales search/negotiation policy remain separate work.
