import { useEffect, useState } from 'preact/hooks';
import { FeedbackLink } from './Feedback.jsx';

// "Shopping lists" view of the Company Management page. Lists belong to a delivery site and are shared by
// everyone who orders for it. Every trade buyer sees their own sites' lists; the head-office admin sees
// every site and can copy a list to other sites. Ordering from a list happens in the store's cart.
// Backend: /customer/lists.
const APP_URL = 'https://clearchoice-b2b.onrender.com';
const SHOW_SITES = 50;

async function listsApi(method, body, query = '') {
  const token = await shopify.sessionToken.get();
  const res = await fetch(`${APP_URL}/customer/lists${query}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

const date = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const who = (by) => String(by || '').replace(/\s*<.*$/, '').replace(/\s*\(customer account\)$/, '');
const products = (n) => `${n} product${n === 1 ? '' : 's'}`;

export function ShoppingLists({ tabs }) {
  const [site, setSite] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null); // list id

  function load(nextSite = site) {
    setLoading(true);
    return listsApi('GET', null, nextSite ? `?site=${encodeURIComponent(nextSite)}` : '')
      .then((d) => { setData(d); setSite(d.site || ''); setError(''); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  const done = (msg) => { setNotice(msg); setError(''); setCreating(false); setEditing(null); return load(); };
  const fail = (msg) => { setError(msg); setNotice(''); };

  if (!data || !data.trade) {
    return (
      <s-page heading="Company Management">
        {error ? <s-banner tone="critical">{error}</s-banner> : data ? <s-text>Shopping lists are for trade customers.</s-text> : <s-text color="subdued">Loading…</s-text>}
      </s-page>
    );
  }
  const current = data.sites.find((s) => s.id === data.site);
  const cart = data.storeUrl ? `${data.storeUrl}/cart#cc-lists` : '';
  return (
    <s-page heading="Company Management" subheading={data.company}>
      <s-stack direction="block" gap="large">
        {data.isAdmin ? tabs : <FeedbackLink page="Shopping lists" />}
        {error && <s-banner tone="critical">{error}</s-banner>}
        {notice && <s-banner tone="success">{notice}</s-banner>}
        <s-section heading="Shopping lists">
          <s-stack direction="block" gap="base">
            <s-text color="subdued">
              Lists are saved for each delivery site and shared with everyone who orders for it. To order from a list, open your cart in the store and choose Add to cart.
            </s-text>
            {cart && <s-link href={cart} target="_blank">Open the store cart</s-link>}
            {data.sites.length > 1 && (
              <s-select label="Site" value={data.site} disabled={loading} onChange={(e) => { setNotice(''); setEditing(null); setCreating(false); load(e.currentTarget.value); }}>
                {data.sites.map((s) => (
                  <s-option key={s.id} value={s.id}>{`${s.name}${s.code ? ` (${s.code})` : ''}${s.lists ? ` · ${s.lists} list${s.lists === 1 ? '' : 's'}` : ''}`}</s-option>
                ))}
              </s-select>
            )}
            {data.sites.length === 1 && <s-text type="strong">{current ? current.name : ''}</s-text>}
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" onClick={() => { setCreating(!creating); setEditing(null); }}>{creating ? 'Cancel' : 'New list'}</s-button>
            </s-stack>
            {creating && <NewList siteId={data.site} onDone={done} onError={fail} />}
            {!data.lists.length && !creating && <s-text color="subdued">This site has no shopping lists yet.</s-text>}
            {data.lists.map((l) =>
              editing === l.id ? (
                <EditList key={l.id} list={l} onCancel={() => setEditing(null)} onDone={done} onError={fail} />
              ) : (
                <ListCard
                  key={l.id}
                  list={l}
                  isAdmin={data.isAdmin}
                  sites={data.sites.filter((s) => s.id !== l.siteId)}
                  onEdit={() => { setEditing(l.id); setCreating(false); setNotice(''); }}
                  onDone={done}
                  onError={fail}
                />
              ),
            )}
          </s-stack>
        </s-section>
      </s-stack>
    </s-page>
  );
}

function NewList({ siteId, onDone, onError }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const r = await listsApi('POST', { action: 'create', siteId, name });
      await onDone(`${r.message}. Choose Edit to add products.`);
    } catch (e) { onError(e.message); }
    finally { setBusy(false); }
  }
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-text-field label="List name, e.g. Weekly order" value={name} maxLength={80} onInput={(e) => setName(e.currentTarget.value)} />
        <s-stack direction="inline" gap="base">
          <s-button variant="primary" loading={busy} onClick={save}>Create list</s-button>
        </s-stack>
      </s-stack>
    </s-box>
  );
}

function ListCard({ list: l, isAdmin, sites, onEdit, onDone, onError }) {
  const [mode, setMode] = useState(''); // '' | 'rename' | 'delete' | 'copy'
  const [name, setName] = useState(l.name);
  const [busy, setBusy] = useState(false);
  async function act(body) {
    setBusy(true);
    try {
      const r = await listsApi('POST', { ...body, listId: l.id });
      await onDone(r.message);
    } catch (e) { onError(e.message); }
    finally { setBusy(false); }
  }
  const preview = l.items.slice(0, 3).map((i) => `${i.quantity} × ${i.title}`).join(', ') + (l.items.length > 3 ? ` and ${l.items.length - 3} more` : '');
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="start">
          <s-stack direction="block" gap="small-200">
            <s-text type="strong">{l.name}</s-text>
            <s-text>{products(l.items.length)}{preview ? `: ${preview}` : ''}</s-text>
            <s-text color="subdued">Updated by {who(l.updatedBy)}, {date(l.updatedAt)}</s-text>
          </s-stack>
          {!mode && (
            <s-stack direction="block" gap="small-200" alignItems="end">
              <s-link onClick={onEdit}>Edit</s-link>
              <s-link onClick={() => setMode('rename')}>Rename</s-link>
              {isAdmin && sites.length > 0 && <s-link onClick={() => setMode('copy')}>Copy to sites</s-link>}
              <s-link onClick={() => setMode('delete')}>Delete</s-link>
            </s-stack>
          )}
        </s-grid>
        {mode === 'rename' && (
          <s-stack direction="block" gap="base">
            <s-text-field label="New name" value={name} maxLength={80} onInput={(e) => setName(e.currentTarget.value)} />
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" loading={busy} onClick={() => act({ action: 'rename', name })}>Save</s-button>
              <s-button variant="secondary" disabled={busy} onClick={() => { setName(l.name); setMode(''); }}>Cancel</s-button>
            </s-stack>
          </s-stack>
        )}
        {mode === 'delete' && (
          <s-stack direction="block" gap="base">
            <s-banner tone="warning">Delete "{l.name}"? It's removed for everyone who orders for this site.</s-banner>
            <s-stack direction="inline" gap="base">
              <s-button tone="critical" loading={busy} onClick={() => act({ action: 'delete' })}>Delete</s-button>
              <s-button variant="secondary" disabled={busy} onClick={() => setMode('')}>Cancel</s-button>
            </s-stack>
          </s-stack>
        )}
        {mode === 'copy' && (
          <CopyToSites
            sites={sites}
            busy={busy}
            onCopy={(ids) => act({ action: 'copy', sites: ids })}
            onCancel={() => setMode('')}
          />
        )}
      </s-stack>
    </s-box>
  );
}

function CopyToSites({ sites, busy, onCopy, onCancel }) {
  const [chosen, setChosen] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = sites.filter((s) => words.every((w) => `${s.name} ${s.code || ''}`.toLowerCase().includes(w)));
  function toggle(id, on) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  function selectShown(on) {
    setChosen((prev) => {
      const next = new Set(prev);
      matches.slice(0, SHOW_SITES).forEach((s) => (on ? next.add(s.id) : next.delete(s.id)));
      return next;
    });
  }
  return (
    <s-stack direction="block" gap="base">
      <s-text color="subdued">A site that already has a list with this name gets its products replaced by this list's.</s-text>
      <s-stack direction="inline" gap="base">
        <s-button variant="primary" loading={busy} disabled={!chosen.size} onClick={() => onCopy([...chosen])}>
          {chosen.size ? `Copy to ${chosen.size} site${chosen.size === 1 ? '' : 's'}` : 'Copy'}
        </s-button>
        <s-button variant="secondary" disabled={busy} onClick={onCancel}>Cancel</s-button>
      </s-stack>
      <s-text-field label="Search sites (name or site code)" value={search} onInput={(e) => setSearch(e.currentTarget.value)} />
      <s-stack direction="inline" gap="base">
        <s-button variant="secondary" onClick={() => selectShown(true)}>Select all shown</s-button>
        <s-button variant="secondary" onClick={() => selectShown(false)}>Clear shown</s-button>
      </s-stack>
      <s-stack direction="block" gap="small-200">
        {matches.slice(0, SHOW_SITES).map((s) => (
          <s-checkbox key={s.id} label={`${s.name}${s.code ? ` (${s.code})` : ''}`} checked={chosen.has(s.id)} onChange={(e) => toggle(s.id, e.currentTarget.checked)} />
        ))}
        {matches.length > SHOW_SITES && <s-text color="subdued">Showing {SHOW_SITES} of {matches.length}. Search to find others.</s-text>}
        {!matches.length && <s-text color="subdued">No sites match your search.</s-text>}
      </s-stack>
    </s-stack>
  );
}

function EditList({ list, onCancel, onDone, onError }) {
  const [items, setItems] = useState(() => list.items.map((i) => ({ ...i })));
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const setQty = (variantId, v) => setItems((prev) => prev.map((i) => (i.variantId === variantId ? { ...i, quantity: v } : i)));
  const remove = (variantId) => setItems((prev) => prev.filter((i) => i.variantId !== variantId));
  const add = (p) => setItems((prev) => (prev.some((i) => i.variantId === p.variantId)
    ? prev.map((i) => (i.variantId === p.variantId ? { ...i, quantity: (Number(i.quantity) || 0) + 1 } : i))
    : [...prev, { ...p, quantity: 1 }]));

  async function find() {
    if (!search.trim()) return;
    setSearching(true);
    try {
      const r = await listsApi('GET', null, `?search=${encodeURIComponent(search.trim())}`);
      setResults(r.products || []);
    } catch (e) { onError(e.message); }
    finally { setSearching(false); }
  }
  async function save() {
    const bad = items.find((i) => !(Number(i.quantity) >= 1) || !Number.isInteger(Number(i.quantity)));
    if (bad) { onError(`Enter a whole quantity of 1 or more for ${bad.title}, or remove it.`); return; }
    setBusy(true);
    try {
      const r = await listsApi('POST', { action: 'set', listId: list.id, items: items.map((i) => ({ variantId: i.variantId, sku: i.sku, title: i.title, quantity: Number(i.quantity) })) });
      await onDone(r.message);
    } catch (e) { onError(e.message); }
    finally { setBusy(false); }
  }
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
          <s-text type="strong">Editing "{list.name}"</s-text>
          <s-stack direction="inline" gap="base">
            <s-button variant="primary" loading={busy} onClick={save}>Save</s-button>
            <s-button variant="secondary" disabled={busy} onClick={onCancel}>Cancel</s-button>
          </s-stack>
        </s-grid>
        {!items.length && <s-text color="subdued">No products yet. Search below to add some.</s-text>}
        {items.map((i) => (
          <s-grid key={i.variantId} gridTemplateColumns="1fr auto" gap="base" alignItems="end">
            <s-number-field label={`${i.title}${i.sku ? ` (${i.sku})` : ''}`} min={1} step={1} value={String(i.quantity)} onInput={(e) => setQty(i.variantId, e.currentTarget.value)} />
            <s-link onClick={() => remove(i.variantId)}>Remove</s-link>
          </s-grid>
        ))}
        <s-divider />
        <s-text type="strong">Add products</s-text>
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="end">
          <s-text-field label="Search by product name or code" value={search} onInput={(e) => setSearch(e.currentTarget.value)} onChange={find} />
          <s-button variant="secondary" loading={searching} onClick={find}>Search</s-button>
        </s-grid>
        {results && !results.length && <s-text color="subdued">No products found.</s-text>}
        {results && results.map((p) => {
          const on = items.find((i) => i.variantId === p.variantId);
          return (
            <s-grid key={p.variantId} gridTemplateColumns="1fr auto" gap="base" alignItems="center">
              <s-stack direction="block" gap="none">
                <s-text>{p.title}</s-text>
                {p.sku && <s-text color="subdued">{p.sku}</s-text>}
              </s-stack>
              <s-link onClick={() => add(p)}>{on ? `Add 1 more (${on.quantity})` : 'Add'}</s-link>
            </s-grid>
          );
        })}
      </s-stack>
    </s-box>
  );
}
