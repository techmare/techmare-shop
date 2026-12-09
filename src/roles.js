// Who can do what in the backoffice and through Claude (MCP). The server checks these on every call;
// the screens only hide what a role can't use.
//
// owner      everything
// admin      everything except the team
// inventory  products, stock, used units (with costs), buy-in requests; can read orders
// orders     orders and customers, reviews
// content    homepage, notes and pages; can publish them; reviews
// staff      accounts made before roles existed: orders, products, used units, reviews, buy-ins (no costs)

export const PERMS = {
  orders: "See orders and customers",
  "orders.edit": "Change orders (status, payment, delivery, calls)",
  products: "Edit products and stock",
  costs: "See costs, serials and margins",
  units: "Take in, inspect and publish used units",
  buyins: "Handle buy-in requests",
  reviews: "Moderate reviews",
  content: "Edit homepage, notes and pages",
  publish: "Publish homepage, notes and pages",
  commerce: "Change commerce settings (delivery, warranty, returns, support)",
  delete: "Archive or delete products",
  audit: "See the activity log",
  team: "Manage the team",
};

const ALL = Object.keys(PERMS);
export const ROLES = {
  owner: { label: "Owner", perms: ALL },
  admin: { label: "Admin", perms: ALL.filter((p) => p !== "team") },
  inventory: { label: "Inventory", perms: ["orders", "products", "costs", "units", "buyins"] },
  orders: { label: "Orders", perms: ["orders", "orders.edit", "reviews"] },
  content: { label: "Content", perms: ["content", "publish", "reviews"] },
  staff: { label: "Staff (before roles)", perms: ["orders", "orders.edit", "products", "units", "buyins", "reviews"], legacy: true },
};

export const roleOf = (user) => ROLES[user?.role] || ROLES.staff;
export const can = (user, perm) => roleOf(user).perms.includes(perm);
export const permsOf = (user) => roleOf(user).perms;
export const roleLabel = (role) => (ROLES[role] || ROLES.staff).label;

// Roles that must use two-step sign-in (they can change settings, the team or publish everything).
// REQUIRE_2FA (wrangler var) can narrow this, e.g. "admin" in the local test store; "off" turns it off.
export function needs2fa(user, env) {
  const v = String(env?.REQUIRE_2FA ?? "").trim();
  const list = !v || v === "on" ? ["owner", "admin"] : v === "off" ? [] : v.split(",").map((x) => x.trim());
  return list.includes(user?.role);
}

// Fields only people with "costs" see (what we paid, the serial, where the unit came from).
const PRIVATE = ["cost", "serial", "source", "margin"];
export function hidePrivate(user, data) {
  if (can(user, "costs")) return data;
  const strip = (o) => {
    if (!o || typeof o !== "object") return o;
    if (Array.isArray(o)) return o.map(strip);
    const out = {};
    for (const [k, v] of Object.entries(o)) if (!PRIVATE.includes(k)) out[k] = v && typeof v === "object" ? strip(v) : v;
    return out;
  };
  return strip(data);
}
