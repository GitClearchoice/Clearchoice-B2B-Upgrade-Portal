// Bulk-change one company contact's role on their sites (Shopify's admin only does it one site at a time).
//   npm run set-role:live -- --email theo@example.com --role admin            (dry run)
//   npm run set-role:live -- --email theo@example.com --role admin --apply
//   add --all-sites to give the role on every site of their company, not just the ones they have now.
// --role admin = "Location admin", ordering = "Ordering only", headoffice = head-office admin (Location admin on
// every site + same powers as the main admin: budgets, approvals, site managers). Reads .env (dev) or .env.live (live).
//   npm run set-role:live -- --email theo@example.com --role headoffice --apply
//   add --own-sites to make them head-office admin of only the sites they have now (e.g. half the portfolio:
//   give them those sites in Shopify first, or with --role admin, then run this).
import { ShopifyAdmin } from "../src/shopify/client.ts";
import { parseHeadOfficeAdmins, writeHeadOfficeAdmins } from "../src/orders/placeOrder.ts";

const args = process.argv.slice(2);
const arg = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const email = (arg("email") ?? "").trim().toLowerCase();
const roleArg = arg("role");
const headOffice = roleArg === "headoffice";
const role = headOffice ? "admin" : roleArg;
const apply = args.includes("--apply");
const ownSites = args.includes("--own-sites");
const allSites = args.includes("--all-sites") || (headOffice && !ownSites);
if (!email || (role !== "admin" && role !== "ordering")) {
  console.log('Usage: npm run set-role:live -- --email person@company.com --role admin|ordering|headoffice [--all-sites | --own-sites] [--apply]');
  process.exit(1);
}

const admin = new ShopifyAdmin({
  shop: process.env.SHOPIFY_SHOP!,
  clientId: process.env.SHOPIFY_CLIENT_ID,
  clientSecret: process.env.SHOPIFY_CLIENT_SECRET,
  accessToken: process.env.SHOPIFY_ACCESS_TOKEN || undefined,
  apiVersion: process.env.SHOPIFY_API_VERSION || undefined,
});

type Page = { hasNextPage: boolean; endCursor: string };
type Assignment = { id: string; role: { id: string; name: string }; companyLocation: { id: string; name: string } | null };

const found: { customers: { nodes: { id: string; displayName: string; companyContactProfiles: { id: string; company: { id: string; name: string } }[] }[] } } = await admin.graphql(
  `#graphql
  query FindContact($q: String!) {
    customers(first: 5, query: $q) { nodes { id displayName companyContactProfiles { id company { id name } } } }
  }`,
  { q: `email:${email}` },
);
const customer = found.customers.nodes[0];
const profile = customer?.companyContactProfiles[0];
if (!customer || !profile) { console.log(`No company contact with the email ${email} on ${admin.shopDomain}.`); process.exit(1); }

const rolesData: { company: { contactRoles: { nodes: { id: string; name: string }[] } } } = await admin.graphql(
  `#graphql
  query Roles($id: ID!) { company(id: $id) { contactRoles(first: 10) { nodes { id name } } } }`,
  { id: profile.company.id },
);
const target = rolesData.company.contactRoles.nodes.find((r) => (role === "admin" ? /admin/i : /order/i).test(r.name));
if (!target) { console.log(`The company has no "${role === "admin" ? "Location admin" : "Ordering only"}" role.`); process.exit(1); }

// Their current site roles.
const current: Assignment[] = [];
let after: string | null = null;
for (let i = 0; i < 40; i++) {
  const d: { companyContact: { roleAssignments: { nodes: Assignment[]; pageInfo: Page } } } = await admin.graphql(
    `#graphql
    query Assignments($id: ID!, $after: String) {
      companyContact(id: $id) { roleAssignments(first: 100, after: $after) { nodes { id role { id name } companyLocation { id name } } pageInfo { hasNextPage endCursor } } }
    }`,
    { id: profile.id, after },
  );
  current.push(...d.companyContact.roleAssignments.nodes);
  if (!d.companyContact.roleAssignments.pageInfo.hasNextPage) break;
  after = d.companyContact.roleAssignments.pageInfo.endCursor;
}

// Which sites: the ones they have now, or every site of the company.
const sites = new Map<string, string>();
for (const a of current) if (a.companyLocation) sites.set(a.companyLocation.id, a.companyLocation.name);
if (allSites) {
  after = null;
  for (let i = 0; i < 40; i++) {
    const d: { company: { locations: { nodes: { id: string; name: string }[]; pageInfo: Page } } } = await admin.graphql(
      `#graphql
      query Locations($id: ID!, $after: String) { company(id: $id) { locations(first: 100, after: $after) { nodes { id name } pageInfo { hasNextPage endCursor } } } }`,
      { id: profile.company.id, after },
    );
    for (const l of d.company.locations.nodes) sites.set(l.id, l.name);
    if (!d.company.locations.pageInfo.hasNextPage) break;
    after = d.company.locations.pageInfo.endCursor;
  }
}

const wrong = current.filter((a) => a.companyLocation && a.role.id !== target.id);
const has = new Set(current.filter((a) => a.companyLocation && a.role.id === target.id).map((a) => a.companyLocation!.id));
const toAssign = [...sites.keys()].filter((id) => !has.has(id));

console.log(`${apply ? "APPLYING" : "Dry run"} on ${admin.shopDomain}: ${customer.displayName} (${email}), ${profile.company.name}`);
console.log(`  Sites: ${sites.size}${allSites ? " (all of the company's)" : " (the ones they have now)"}; already ${target.name}: ${has.size}; to change/add: ${toAssign.length}`);
if (!apply) { console.log("Nothing changed. Add --apply to do it."); process.exit(0); }

type UserError = { message: string };
for (let i = 0; i < wrong.length; i += 50) {
  const r: { companyContactRevokeRoles: { userErrors: UserError[] } } = await admin.graphql(
    `#graphql
    mutation Revoke($id: ID!, $ids: [ID!]!) { companyContactRevokeRoles(companyContactId: $id, roleAssignmentIds: $ids) { userErrors { message } } }`,
    { id: profile.id, ids: wrong.slice(i, i + 50).map((a) => a.id) },
  );
  if (r.companyContactRevokeRoles.userErrors.length) throw new Error(r.companyContactRevokeRoles.userErrors.map((e) => e.message).join("; "));
}
for (let i = 0; i < toAssign.length; i += 50) {
  const r: { companyContactAssignRoles: { userErrors: UserError[] } } = await admin.graphql(
    `#graphql
    mutation Assign($id: ID!, $roles: [CompanyContactRoleAssign!]!) { companyContactAssignRoles(companyContactId: $id, rolesToAssign: $roles) { userErrors { message } } }`,
    { id: profile.id, roles: toAssign.slice(i, i + 50).map((l) => ({ companyContactRoleId: target.id, companyLocationId: l })) },
  );
  if (r.companyContactAssignRoles.userErrors.length) throw new Error(r.companyContactAssignRoles.userErrors.map((e) => e.message).join("; "));
  console.log(`  ${Math.min(i + 50, toAssign.length)} of ${toAssign.length} done`);
}
console.log(`Done: ${customer.displayName} is now ${target.name} on ${sites.size} site(s).`);

// Head-office admin list (company metafield b2b.head_office_admins). Any other role takes them off it.
const ho: { company: { extra: { value: string } | null } } = await admin.graphql(
  `#graphql
  query HeadOffice($id: ID!) { company(id: $id) { extra: metafield(namespace: "b2b", key: "head_office_admins") { value } } }`,
  { id: profile.company.id },
);
const list = parseHeadOfficeAdmins(ho.company.extra?.value);
const others = list.filter((e) => e.id !== profile.id);
const next = headOffice ? [...others, { id: profile.id, sites: allSites ? null : [...sites.keys()] }] : others;
if (writeHeadOfficeAdmins(next) !== writeHeadOfficeAdmins(list)) {
  const r: { metafieldsSet: { userErrors: UserError[] } } = await admin.graphql(
    `#graphql
    mutation HeadOfficeSave($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: profile.company.id, namespace: "b2b", key: "head_office_admins", type: "json", value: writeHeadOfficeAdmins(next) }] },
  );
  if (r.metafieldsSet.userErrors.length) throw new Error(r.metafieldsSet.userErrors.map((e) => e.message).join("; "));
  console.log(headOffice ? `${customer.displayName} is now a head-office admin of ${profile.company.name} (${allSites ? "all sites" : `${sites.size} site(s)`}).` : `${customer.displayName} is no longer a head-office admin.`);
}
