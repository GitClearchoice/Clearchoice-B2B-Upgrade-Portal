// Which copy of the app this page talks to: the dev store uses the dev service (Unleashed sandbox),
// every other store (the live store) the live service. Read from the session token's "dest" (the shop),
// so one build of the extension works for both apps.
const DEV_STORE = 'clearchoice-upgrade.myshopify.com';
const DEV_URL = 'https://clearchoice-b2b.onrender.com';
// Keep in step with application_url in shopify.app.live.toml (the live Render service).
const LIVE_URL = 'https://clearchoice-b2b-live.onrender.com';

let cached = null;

/** Session token + the app URL for this store. */
export async function appSession() {
  const token = await shopify.sessionToken.get();
  if (!cached) {
    let shop = '';
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(part + '==='.slice((part.length + 3) % 4)));
      shop = String(payload.dest || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    } catch (e) {
      shop = '';
    }
    cached = shop === DEV_STORE || !shop ? DEV_URL : LIVE_URL;
  }
  return { token, appUrl: cached };
}
