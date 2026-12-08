import { useState } from 'preact/hooks';
import { appSession } from './appUrl.js';

// Shown on Company Management to customers who aren't on a trade account, with an "Apply here" form
// (backend: app/routes/customer.trade-apply.tsx, emailed to staff).
const FEATURES = [
  'Budget tracking',
  'POD (proof of delivery) tracking',
  'Report exporting',
  'Shopping lists',
  'Trade pricing based on spend tiers',
];
const SPEND = ['Under $500', '$500 – $2,000', '$2,000 – $5,000', '$5,000 – $10,000', 'Over $10,000'];
const EMPTY = { businessName: '', abn: '', contactName: '', phone: '', address: '', sites: '', monthlySpend: '', message: '' };

async function applyApi(method, body) {
  const { token, appUrl } = await appSession();
  const res = await fetch(`${appUrl}/customer/trade-apply`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

export function TradeOnly() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.currentTarget.value }));

  async function start() {
    setOpen(true);
    setMsg({ tone: '', text: '' });
    try {
      const me = await applyApi('GET');
      setEmail(me.email || '');
      setForm((f) => ({ ...f, contactName: f.contactName || me.name || '', phone: f.phone || me.phone || '' }));
    } catch {
      // Filling in is a convenience only.
    }
  }

  async function send() {
    const abn = form.abn.replace(/\D/g, '');
    const missing = !form.businessName.trim() ? 'your business name' : abn.length !== 11 ? 'your 11-digit ABN'
      : !form.contactName.trim() ? 'a contact name' : !form.phone.trim() ? 'a phone number' : !form.address.trim() ? 'your business address' : '';
    if (missing) { setMsg({ tone: 'critical', text: `Please enter ${missing}.` }); return; }
    setBusy(true);
    try {
      const data = await applyApi('POST', form);
      setMsg({ tone: 'success', text: data.message });
      setSent(true);
      setOpen(false);
      setForm(EMPTY);
    } catch (e) {
      setMsg({ tone: 'critical', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <s-section>
      <s-stack direction="block" gap="base">
        <s-heading>This page is for trade customers</s-heading>
        <s-text>Features include:</s-text>
        <s-stack direction="block" gap="small-200">
          {FEATURES.map((f) => <s-text key={f}>• {f}</s-text>)}
        </s-stack>
        {msg.text && <s-banner tone={msg.tone}>{msg.text}</s-banner>}
        {!open && !sent && (
          <s-stack direction="inline" gap="base">
            <s-button variant="primary" onClick={start}>Apply here</s-button>
          </s-stack>
        )}
        {open && (
          <s-box padding="base" border="base" borderRadius="base">
            <s-stack direction="block" gap="base">
              <s-text type="strong">Apply for a trade account</s-text>
              <s-text color="subdued">Tell us about your business and our team will be in touch.{email ? ` We'll reply to ${email}.` : ''}</s-text>
              <s-text-field label="Business name" required value={form.businessName} onInput={set('businessName')} />
              <s-text-field label="ABN" required value={form.abn} onInput={set('abn')} />
              <s-text-field label="Contact name" required value={form.contactName} onInput={set('contactName')} />
              <s-text-field label="Phone" required value={form.phone} onInput={set('phone')} />
              <s-text-field label="Business address" required value={form.address} onInput={set('address')} />
              <s-text-field label="Number of delivery sites (optional)" value={form.sites} onInput={set('sites')} />
              <s-select label="Estimated monthly spend (optional)" value={form.monthlySpend} onChange={set('monthlySpend')}>
                <s-option value="">Choose…</s-option>
                {SPEND.map((s) => <s-option key={s} value={s}>{s}</s-option>)}
              </s-select>
              <s-text-area label="Anything else we should know? (optional)" rows={4} maxLength={4000} value={form.message} onInput={set('message')} />
              <s-stack direction="inline" gap="base">
                <s-button variant="primary" loading={busy} onClick={send}>Send application</s-button>
                <s-button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</s-button>
              </s-stack>
            </s-stack>
          </s-box>
        )}
      </s-stack>
    </s-section>
  );
}
