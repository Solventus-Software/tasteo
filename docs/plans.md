# Plans and the free menu tier

Every restaurant has a tier. It decides which areas of Tasteo the restaurant
can use, and the server enforces it: a call to a locked area returns
`FEATURE_LOCKED`, however it was made.

| Tier | Includes |
| --- | --- |
| `menu` (free) | Menu editor (categories, dishes, prices, photos, set menus), restaurant profile and hours, the look of the public menu, the public menu page and its QR code |
| `basic`, `pro` | Everything: register, orders, tables and QR ordering, kitchen, online payments, invoices, staff, inventory, analytics. `basic` has lower limits |
| `none` | Only settings, so the restaurant can subscribe |

## How a restaurant's tier is decided

1. **Early access** granted by a platform admin → everything (`pro`).
2. **An active subscription** (when plans are sold) → its plan.
3. Otherwise **`FREE_TIER`**:

| `FREE_TIER` | Without a plan |
| --- | --- |
| `full` | everything. The default when there are no plans to sell (no Stripe, or `SUBSCRIPTIONS_ENABLED=false`): a self-hosted install has everything on |
| `menu` | the free menu tier. The rest shows as **Early access** |
| `none` | nothing until the restaurant subscribes. The default while plans are sold |

Common setups:

- **Self-hosting for your own restaurants:** leave `FREE_TIER` empty.
- **Free digital menus, everything else by invitation** (the hosted Tasteo setup):
  `FREE_TIER=menu` and `SUBSCRIPTIONS_ENABLED=false`. Restaurants ask for a
  locked area from its **Early access** card. You see them in **Admin → Early
  access** and grant access there.
- **Free menu, paid plans for the rest:** `FREE_TIER=menu` with Stripe and plans.

## Early-access waiting list

On the free tier, locked areas stay in the sidebar with a lock. Opening one
shows what it does and a **Join the waiting list** button, with one optional
question: "What do you use today to take orders?". Each restaurant is listed
once per area (`feature_interest` table).

## Abuse limits for public sign-up

- Anyone can create at most 5 restaurants a day.
- With `FREE_TIER=menu`, one person can own at most 3 free restaurants, and the
  email must be verified. Turn on email verification in Clerk and keep
  `email_verified` in the `convex` JWT template.
- A free restaurant that still has no dishes `FREE_IDLE_DAYS` days after it was
  created (30 by default) is archived by a daily job. It is not deleted: an
  admin can unarchive it.
