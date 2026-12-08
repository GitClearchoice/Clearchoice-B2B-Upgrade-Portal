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
const blankRef = () => ({ company: '', contact: '', phone: '', email: '' });
const EMPTY = { businessName: '', abn: '', contactName: '', phone: '', statementEmail: '', address: '', sites: '', monthlySpend: '', creditLimit: '', message: '', references: [blankRef(), blankRef(), blankRef()] };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LICENCE_MAX = 7 * 1024 * 1024;

async function toBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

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

export function TradeOnly({ problem } = {}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [sent, setSent] = useState(false);
  const [licence, setLicence] = useState(null); // { name, data }
  const [reading, setReading] = useState(false);

  async function onLicence(event) {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    if (!file) return;
    if (file.size > LICENCE_MAX) { setMsg({ tone: 'critical', text: 'That photo is too big. Please use a photo under 7MB.' }); return; }
    setReading(true);
    try {
      setLicence({ name: file.name || 'licence', data: await toBase64(file) });
      setMsg({ tone: '', text: '' });
    } catch {
      setMsg({ tone: 'critical', text: 'That file couldn\'t be read. Please try another photo.' });
    } finally {
      setReading(false);
    }
  }
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.currentTarget.value }));
  const setRef = (i, k) => (e) => {
    const v = e.currentTarget.value;
    setForm((f) => ({ ...f, references: f.references.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));
  };

  async function start() {
    setOpen(true);
    setMsg({ tone: '', text: '' });
    try {
      const me = await applyApi('GET');
      setEmail(me.email || '');
      setForm((f) => ({ ...f, contactName: f.contactName || me.name || '', phone: f.phone || me.phone || '', statementEmail: f.statementEmail || me.email || '' }));
    } catch {
      // Filling in is a convenience only.
    }
  }

  async function send() {
    const abn = form.abn.replace(/\D/g, '');
    let missing = !form.businessName.trim() ? 'your business name' : abn.length !== 11 ? 'your 11-digit ABN'
      : !form.contactName.trim() ? 'a contact name' : !form.phone.trim() ? 'a phone number' : !EMAIL.test(form.statementEmail.trim()) ? 'a valid statement / invoice email address' : !form.address.trim() ? 'your business address' : '';
    const credit = Number(String(form.creditLimit).replace(/[$,\s]/g, ''));
    if (!missing && !(credit > 0)) missing = 'the credit limit you\'d like';
    form.references.forEach((r, i) => {
      if (missing) return;
      const n = ` for trade reference ${i + 1}`;
      if (!r.company.trim()) missing = `the company name${n}`;
      else if (!r.contact.trim()) missing = `the contact name${n}`;
      else if (!r.phone.trim()) missing = `a phone number${n}`;
      else if (!EMAIL.test(r.email.trim())) missing = `a valid email${n}`;
    });
    if (!missing && !licence) missing = 'a photo of your Australian driver licence (upload it below the references)';
    if (missing) { setMsg({ tone: 'critical', text: `Please enter ${missing}.` }); return; }
    setBusy(true);
    try {
      const data = await applyApi('POST', { ...form, licence: { data: licence.data } });
      setMsg({ tone: 'success', text: data.message });
      setSent(true);
      setOpen(false);
      setForm(EMPTY);
      setLicence(null);
    } catch (e) {
      setMsg({ tone: 'critical', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  if (problem) {
    // A trade contact whose sites aren't ready (closed, or not linked to Unleashed): not the apply form.
    return (
      <s-section>
        <s-stack direction="block" gap="base">
          <s-heading>Your trade account isn't ready yet</s-heading>
          <s-text>{problem}</s-text>
          <s-text>Please contact us on (02) 9557 0111 and we'll sort it out.</s-text>
        </s-stack>
      </s-section>
    );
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
              <s-email-field label="Statement / invoice email address" required value={form.statementEmail} onInput={set('statementEmail')} />
              <s-text-field label="Business address" required value={form.address} onInput={set('address')} />
              <s-number-field label="Credit limit requested ($)" required min={1} step={1} value={form.creditLimit} onInput={set('creditLimit')} />
              <s-text-field label="Number of delivery sites (optional)" value={form.sites} onInput={set('sites')} />
              <s-select label="Estimated monthly spend (optional)" value={form.monthlySpend} onChange={set('monthlySpend')}>
                <s-option value="">Choose…</s-option>
                {SPEND.map((s) => <s-option key={s} value={s}>{s}</s-option>)}
              </s-select>
              <s-text type="strong">Trade references</s-text>
              <s-text color="subdued">Three businesses you have a credit account with.</s-text>
              {form.references.map((r, i) => (
                <s-box key={i} padding="base" border="base" borderRadius="base">
                  <s-stack direction="block" gap="small-200">
                    <s-text type="strong">Reference {i + 1}</s-text>
                    <s-text-field label="Company name" required value={r.company} onInput={setRef(i, 'company')} />
                    <s-text-field label="Contact name" required value={r.contact} onInput={setRef(i, 'contact')} />
                    <s-text-field label="Phone number" required value={r.phone} onInput={setRef(i, 'phone')} />
                    <s-text-field label="Email" required value={r.email} onInput={setRef(i, 'email')} />
                  </s-stack>
                </s-box>
              ))}
              <s-text type="strong">Driver licence</s-text>
              <s-text color="subdued">A clear photo of the front of your Australian driver licence (JPEG, PNG, HEIC or PDF, under 7MB). It's sent only to our accounts team with your application.</s-text>
              <s-drop-zone label="Driver licence photo" accept="image/jpeg,image/png,image/heic,image/heif,application/pdf" disabled={busy || reading} onChange={onLicence} />
              {reading && <s-text color="subdued">Reading photo…</s-text>}
              {licence && !reading && (
                <s-stack direction="inline" gap="base">
                  <s-text>✓ {licence.name}</s-text>
                  <s-link onClick={() => setLicence(null)}>Remove</s-link>
                </s-stack>
              )}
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
