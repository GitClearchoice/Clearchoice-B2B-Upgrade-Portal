import { useEffect, useState } from 'preact/hooks';
import { appSession } from './appUrl.js';
import { TradeOnly } from './TradeOnly.jsx';


const money = (n) => '$' + Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const poLabel = (po) => (/^(NO )?PO\b/i.test(po || '') ? po : `PO ${po}`);

async function ordersApi(query) {
  const { token, appUrl } = await appSession();
  const res = await fetch(`${appUrl}/customer/orders${query}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

export function MyOrders({ tabs, heading = 'My orders' }) {
  const [filters, setFilters] = useState({ site: '', from: '', to: '' });
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [dating, setDating] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  function load(f = filters, page = 0) {
    setLoading(true);
    const q = [['site', f.site], ['from', f.from], ['to', f.to], ['page', page ? String(page) : '']]
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&');
    return ordersApi(q ? `?${q}` : '')
      .then((d) => { setData(d); setOrders((prev) => (page ? [...prev, ...d.orders] : d.orders)); setError(''); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  function change(patch) {
    const next = { ...filters, ...patch };
    setFilters(next);
    load(next, 0);
  }
  function applyDates() {
    if (!from && !to) { setError('Choose a From date, a To date, or both.'); return; }
    if (from && to && from > to) { setError('The To date is before the From date.'); return; }
    setDating(false);
    change({ from, to });
  }

  if (!data || !data.trade) {
    return (
      <s-page heading="Company Management">
        {tabs}
        {error ? <s-banner tone="critical">{error}</s-banner> : data ? <TradeOnly problem={data.problem} /> : <s-text color="subdued">Loading…</s-text>}
      </s-page>
    );
  }
  const more = (data.page + 1) * data.pageSize < data.total;
  return (
    <s-page heading="Company Management" subheading={data.company}>
      <s-stack direction="block" gap="large">
        {tabs}
        {error && <s-banner tone="critical">{error}</s-banner>}
        <s-section heading={heading}>
          <s-stack direction="block" gap="base">
            <s-text color="subdued">
              {data.isAdmin ? 'Every order for your company\'s sites' : 'Every order for the sites you look after'}, with its progress. We email the person who placed an order when it's dispatched.
            </s-text>
            {data.sites.length > 1 && (
              <s-select label="Site" value={filters.site} disabled={loading} onChange={(e) => change({ site: e.currentTarget.value })}>
                <s-option value="">All sites</s-option>
                {data.sites.map((s) => <s-option key={s.id} value={s.id}>{s.name}</s-option>)}
              </s-select>
            )}
            <s-stack direction="inline" gap="base">
              <s-button variant="secondary" onClick={() => { setDating(!dating); setFrom(filters.from); setTo(filters.to); }}>{dating ? 'Close date filter' : 'Filter by date'}</s-button>
              {(filters.from || filters.to) && <s-button variant="secondary" onClick={() => { setFrom(''); setTo(''); setDating(false); change({ from: '', to: '' }); }}>Clear dates</s-button>}
            </s-stack>
            {dating && (
              <s-box padding="base" border="base" borderRadius="base">
                <s-stack direction="block" gap="base">
                  <s-grid gridTemplateColumns="1fr 1fr" gap="base">
                    <s-date-field label="From" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
                    <s-date-field label="To" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
                  </s-grid>
                  <s-stack direction="inline" gap="base">
                    <s-button variant="primary" onClick={applyDates}>Show orders</s-button>
                  </s-stack>
                </s-stack>
              </s-box>
            )}
            <s-text type="strong">
              {data.total} order{data.total === 1 ? '' : 's'}
              {filters.from || filters.to ? ` ${filters.from && filters.to ? `from ${date(filters.from)} to ${date(filters.to)}` : filters.from ? `from ${date(filters.from)}` : `up to ${date(filters.to)}`}` : ''}
            </s-text>
            {!orders.length && !loading && <s-text color="subdued">No orders yet{filters.site || filters.from || filters.to ? ' for this selection' : ''}.</s-text>}
            {orders.map((o) => <OrderCard key={o.id} o={o} onPo={(id, po) => setOrders((prev) => prev.map((x) => (x.id === id ? { ...x, po, canAddPo: false } : x)))} />)}
            {more && (
              <s-stack direction="inline" gap="base">
                <s-button variant="secondary" loading={loading} onClick={() => load(filters, data.page + 1)}>Show more orders</s-button>
              </s-stack>
            )}
          </s-stack>
        </s-section>
      </s-stack>
    </s-page>
  );
}

// Customer account badges only come in grey or red, so each status also gets its own icon.
const STATUS_ICON = {
  'Waiting for approval': 'clock',
  'Sending to Clearchoice': 'upload',
  'Received by Clearchoice': 'order',
  'Being processed': 'reorder',
  Backordered: 'alert-triangle',
  Dispatched: 'truck',
  Delivered: 'delivered',
  Cancelled: 'x-circle',
  Declined: 'x-circle',
};

async function addPo(orderId, po) {
  const { token, appUrl } = await appSession();
  const res = await fetch(`${appUrl}/customer/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ action: 'po', orderId, po }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The PO number couldn\'t be saved. Please try again.');
  return data;
}

function OrderCard({ o, onPo }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [po, setPo] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ tone: '', text: '' });
  async function savePo() {
    if (!po.trim()) { setMsg({ tone: 'critical', text: 'Enter the PO number.' }); return; }
    setBusy(true);
    try {
      const r = await addPo(o.id, po.trim());
      setMsg({ tone: 'success', text: r.message });
      setAdding(false);
      onPo(o.id, po.trim());
    } catch (e) {
      setMsg({ tone: 'critical', text: e.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="small-200">
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="start">
          <s-stack direction="block" gap="small-300">
            <s-text type="strong">{date(o.placed)} · {money(o.goodsExGst)} ex GST</s-text>
            <s-text>{o.site}</s-text>
          </s-stack>
          <s-badge tone={o.tone === 'critical' ? 'critical' : 'neutral'} icon={STATUS_ICON[o.status] || 'order'}>{o.status}</s-badge>
        </s-grid>
        <s-text color="subdued">{[o.so || o.reference, poLabel(o.po), o.buyer].filter(Boolean).join(' · ')}</s-text>
        {o.canAddPo && !adding && (
          <s-stack direction="inline" gap="base">
            <s-button variant="primary" onClick={() => { setAdding(true); setMsg({ tone: '', text: '' }); }}>Add PO number</s-button>
          </s-stack>
        )}
        {adding && (
          <s-stack direction="block" gap="small-200">
            <s-text-field label="PO number" value={po} maxLength={80} onInput={(e) => setPo(e.currentTarget.value)} />
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" loading={busy} onClick={savePo}>Save PO number</s-button>
              <s-button variant="secondary" disabled={busy} onClick={() => setAdding(false)}>Cancel</s-button>
            </s-stack>
          </s-stack>
        )}
        {msg.text && <s-banner tone={msg.tone}>{msg.text}</s-banner>}
        {o.status !== 'Waiting for approval' && o.statusAt !== o.placed && <s-text color="subdued">{o.status} {date(o.statusAt)}</s-text>}
        {o.decision && <s-text color="subdued">Declined by {o.decision.by || 'your head-office admin'}{o.decision.note ? `: ${o.decision.note}` : ''}</s-text>}
        {(o.pods || []).map((p, i) => (
          <s-stack key={p.id} direction="inline" gap="small-200" alignItems="center">
            <s-icon type="delivered" size="small" />
            {p.url
              ? <s-link href={p.url} target="_blank">Proof of delivery{o.pods.length > 1 ? ` ${i + 1}` : ''} ({p.photos} photo{p.photos === 1 ? '' : 's'}, {date(p.at)})</s-link>
              : <s-text>Proof of delivery {date(p.at)}</s-text>}
          </s-stack>
        ))}
        <s-link onClick={() => setOpen(!open)}>{open ? 'Hide products' : `Show products (${o.lines.length})`}</s-link>
        {open && (
          <s-stack direction="block" gap="small-300">
            {o.lines.map((l, i) => (
              <s-grid key={i} gridTemplateColumns="1fr auto" gap="base">
                <s-text>{l.quantity} × {l.title}{l.title !== l.sku ? ` (${l.sku})` : ''}</s-text>
                <s-text>{money(l.lineExGst)}</s-text>
              </s-grid>
            ))}
            {o.note && <s-text color="subdued">Delivery note: {o.note}</s-text>}
          </s-stack>
        )}
      </s-stack>
    </s-box>
  );
}
