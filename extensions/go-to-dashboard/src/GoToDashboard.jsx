import '@shopify/ui-extensions/preact';
import { appSession } from './appUrl.js';

// Orders page block (shows nothing): sends head-office admins on to Company Management when they
// arrive on Orders, at most once every few hours, so they can still open Orders afterwards.
// Retail customers and site managers stay on Orders.
const KEY = 'cc-dashboard-redirect';
const EVERY = 4 * 3600_000;

export default async () => {
  try {
    const last = await shopify.storage.read(KEY);
    if (typeof last === 'number' && Date.now() - last < EVERY) return;
    const { token, appUrl } = await appSession();
    const res = await fetch(`${appUrl}/customer/me`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!res.ok) return;
    const me = await res.json();
    if (!me.trade || !me.isAdmin) return;
    await shopify.storage.write(KEY, Date.now());
    // The site-budgets extension's full page = Company Management.
    const nav = typeof navigation !== 'undefined' ? navigation : shopify.navigation;
    nav.navigate('extension:site-budgets/', { history: 'replace' });
  } catch (e) {
    // Never get in the way of the Orders page.
  }
};
