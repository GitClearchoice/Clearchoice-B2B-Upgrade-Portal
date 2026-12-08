import '@shopify/ui-extensions/preact';
import { Fragment, render } from 'preact';
import { useEffect, useErrorBoundary, useState } from 'preact/hooks';
import { SiteManagers } from './Managers.jsx';
import { ShoppingLists } from './Lists.jsx';
import { FeedbackLink } from './Feedback.jsx';
import { MyOrders } from './Orders.jsx';
import { appSession } from './appUrl.js';
import { TradeOnly } from './TradeOnly.jsx';

const PAGE_SIZE = 25;

export default async () => {
  render(<Safe />, document.body);
};

// If anything on the page fails, show the error instead of Shopify's "problem loading this page".
function Safe() {
  const [err, reset] = useErrorBoundary((e) => console.error('Site budgets:', e));
  if (err) {
    return (
      <s-page heading="Company Management">
        <s-banner tone="critical">Sorry, something went wrong on this page: {String(err && err.message ? err.message : err)}</s-banner>
        <s-button variant="secondary" onClick={reset}>Try again</s-button>
      </s-page>
    );
  }
  return <Root />;
}

// Two views on one page: Site budgets and Site managers. The "Site Managers" menu item links to this
// page's sub-path /managers (Shopify drops query strings on page links; a second full-page extension
// wouldn't load).
function currentUrl() {
  try {
    return (shopify.navigation && shopify.navigation.currentEntry && shopify.navigation.currentEntry.url) || '';
  } catch (e) {
    return '';
  }
}
const viewFor = (url) => (/managers/i.test(url) ? 'managers' : /lists/i.test(url) ? 'lists' : /orders/i.test(url) ? 'orders' : 'budgets');

function Root() {
  const [view, setView] = useState(() => viewFor(currentUrl()));
  useEffect(() => {
    if (!shopify.navigation || !shopify.navigation.addEventListener) return undefined;
    const onChange = () => setView(viewFor(currentUrl()));
    shopify.navigation.addEventListener('currententrychange', onChange);
    return () => shopify.navigation.removeEventListener('currententrychange', onChange);
  }, []);
  const [requesting, setRequesting] = useState(false);
  const [requestMsg, setRequestMsg] = useState({ tone: '', text: '' });
  const [reloadKey, setReloadKey] = useState(0); // reload the page data after a request (pending list)
  const tabs = (
    <s-stack direction="block" gap="base">
      <s-stack direction="inline" gap="base">
        {/* All three in the same (primary) colour; the page heading shows which view is open. */}
        <s-button variant="primary" onClick={() => setView('budgets')}>Site budgets</s-button>
        <s-button variant="primary" onClick={() => setView('managers')}>Site managers</s-button>
        <s-button variant="primary" onClick={() => setView('orders')}>Orders</s-button>
        <s-button variant="primary" onClick={() => setView('lists')}>Shopping lists</s-button>
        <s-button variant="primary" onClick={() => { setRequestMsg({ tone: '', text: '' }); setRequesting(!requesting); }}>{requesting ? 'Cancel request' : 'Request a new site'}</s-button>
      </s-stack>
      {requestMsg.text && <s-banner tone={requestMsg.tone}>{requestMsg.text}</s-banner>}
      <FeedbackLink page={view === 'managers' ? 'Site managers' : view === 'lists' ? 'Shopping lists' : view === 'orders' ? 'Orders' : 'Site budgets'} />
      {requesting && (
        <RequestSite
          onDone={(msg) => { setRequesting(false); setRequestMsg({ tone: 'success', text: msg }); setReloadKey(reloadKey + 1); }}
          onError={(msg) => setRequestMsg({ tone: 'critical', text: msg })}
        />
      )}
    </s-stack>
  );
  if (view === 'lists') return <ShoppingLists tabs={tabs} />;
  if (view === 'orders') return <MyOrders tabs={tabs} heading="Orders" />;
  return view === 'managers' ? <SiteManagers tabs={tabs} /> : <SiteBudgets key={reloadKey} tabs={tabs} />;
}

function BuyerHome() {
  const [view, setView] = useState(() => (/lists/i.test(currentUrl()) ? 'lists' : 'orders'));
  const tabs = (
    <s-stack direction="block" gap="base">
      <s-stack direction="inline" gap="base">
        <s-button variant="primary" onClick={() => setView('orders')}>My orders</s-button>
        <s-button variant="primary" onClick={() => setView('lists')}>Shopping lists</s-button>
      </s-stack>
      <FeedbackLink page={view === 'lists' ? 'Shopping lists' : 'My orders'} />
    </s-stack>
  );
  return view === 'lists' ? <ShoppingLists tabs={tabs} /> : <MyOrders tabs={tabs} />;
}

// "PO 4500123", but not "PO PO REQUIRED - …" / "PO NO PO REQUIRED - …".
const poLabel = (po) => (/^(NO )?PO\b/i.test(po || '') ? po : `PO ${po}`);
const money = (n) => '$' + Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

async function api(method, path, body) {
  const { token, appUrl } = await appSession();
  const res = await fetch(`${appUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function SiteBudgets({ tabs }) {
  const [params, setParams] = useState({ quarter: '', fy: '', site: '', orderSites: '', from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState(''); // '' | 'year' | 'orders'

  function load(next = params) {
    setLoading(true);
    const q = [['quarter', next.quarter], ['fy', next.fy], ['site', next.site], ['orderSites', next.orderSites], ['from', next.from], ['to', next.to]]
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&');
    return api('GET', `/customer/budgets${q ? `?${q}` : ''}`)
      .then((d) => { setData(d); setError(''); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  function change(patch) {
    const next = { ...params, ...patch };
    setParams(next);
    load(next);
  }

  if (!data) {
    // No admin buttons until we know this person is the head-office admin.
    return (
      <s-page heading="Company Management">
        {error ? <s-banner tone="critical">{error}</s-banner> : <s-text color="subdued">Loading…</s-text>}
      </s-page>
    );
  }
  if (!data.trade) {
    return <s-page heading="Company Management"><TradeOnly problem={data.problem} /></s-page>;
  }
  // Other buyers (site managers): their sites' orders and shopping lists (budgets and managers are for the admin).
  if (!data.isAdmin) return <BuyerHome />;

  return (
    <s-page heading="Company Management" subheading={data.company}>
      <s-stack direction="block" gap="large">
        {tabs}
        {error && <s-banner tone="critical">{error}</s-banner>}
        {notice && <s-banner tone="success">{notice}</s-banner>}
        <Approvals items={data.approvals} />
        <s-query-container>
          <s-stack direction="block" gap="large">
            <Quarter data={data} loading={loading} onQuarter={(quarter) => change({ quarter })} onSaved={(msg) => { setNotice(msg); load(); }} onError={setError} />
            {/* Year summary and order history as two cards side by side (stacked on a phone); a click opens it below. */}
            <s-grid gridTemplateColumns={TWO_COLS} gap="base">
              <YearCard data={data} active={panel === 'year'} onClick={() => setPanel(panel === 'year' ? '' : 'year')} />
              <OrdersCard data={data} active={panel === 'orders'} onClick={() => setPanel(panel === 'orders' ? '' : 'orders')} />
            </s-grid>
            {panel === 'year' && <Year data={data} loading={loading} onFy={(fy) => change({ fy })} onSite={(site) => change({ site })} />}
            {panel === 'orders' && <Orders data={data} onSites={(ids) => change({ orderSites: ids.join(',') })} onDates={(from, to) => change({ from, to })} />}
          </s-stack>
        </s-query-container>
      </s-stack>
    </s-page>
  );
}

// One-line summary of a section with a Show / Hide link, so the page stays short (expand what you need).
function Toggle({ summary, open, onToggle, showLabel, hideLabel = 'Hide' }) {
  return (
    <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
      {typeof summary === 'string' ? <s-text type="strong">{summary}</s-text> : summary}
      <s-link onClick={onToggle}>{open ? hideLabel : showLabel}</s-link>
    </s-grid>
  );
}

function Approvals({ items }) {
  if (!items.length) return null;
  return (
    <s-section heading={`Waiting for your approval (${items.length})`}>
      <s-stack direction="block" gap="base">
        {items.map((a) => (
          <s-box key={a.id} padding="base" border="base" borderRadius="base">
            {/* Details on the left, the Review order button on the right, centred against the three lines. */}
            <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
              <s-stack direction="block" gap="small-200">
                <s-text type="strong">{a.site}</s-text>
                <s-text color="subdued">{a.buyer} · {date(a.placed)} · {poLabel(a.po)}</s-text>
                <s-text>{money(a.goodsExGst)} ex GST</s-text>
              </s-stack>
              {a.reviewUrl ? <s-button href={a.reviewUrl} target="_blank" variant="primary">Review order</s-button> : <s-text />}
            </s-grid>
          </s-box>
        ))}
      </s-stack>
    </s-section>
  );
}

function Quarter({ data, loading, onQuarter, onSaved, onError }) {
  const [open, setOpen] = useState(data.sites.length <= 5);
  const [search, setSearch] = useState('');
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);

  // Import: the CSV is read here and sent to the app, which checks every row before saving any.
  async function onFile(event) {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    if (!file) return;
    setBusy(true);
    try {
      const csv = await file.text();
      const r = await api('POST', '/customer/budgets', { action: 'import', csv });
      setImporting(false);
      const missing = r.unknown && r.unknown.length ? ` Not found: ${r.unknown.slice(0, 5).join(', ')}${r.unknown.length > 5 ? '…' : ''}.` : '';
      onSaved(`Imported budgets for ${r.updated} site${r.updated === 1 ? '' : 's'}.${missing}`);
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const [shown, setShown] = useState(PAGE_SIZE);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const [overOnly, setOverOnly] = useState(false);
  const matches = data.sites
    .filter((s) => !overOnly || isOver(s))
    .filter((s) => words.every((w) => `${s.name} ${s.code || ''}`.toLowerCase().includes(w)));
  return (
    <s-section>
      <s-stack direction="block" gap="base">
        {/* BUDGETS / Q2 FY2027 / Oct – Dec 2026 on the left, Export and Import on the right. */}
        <s-grid gridTemplateColumns={HEADER_COLS} gap="base" alignItems="start">
          <s-stack direction="block" gap="small-300">
            <s-text color="subdued" type="strong">BUDGETS</s-text>
            <s-heading>{period(data.quarter.label).name}</s-heading>
            <s-text color="subdued">{period(data.quarter.label).dates.replace('–', ' – ')}</s-text>
          </s-stack>
          <s-stack direction="inline" gap="base">
            {data.budgetsExportUrl && <s-button href={data.budgetsExportUrl} target="_blank" variant="secondary">Export CSV</s-button>}
            <s-button variant="primary" onClick={() => { setImporting(!importing); setOpen(true); }}>{importing ? 'Cancel import' : 'Import CSV'}</s-button>
          </s-stack>
        </s-grid>
        {data.sites.length > 5 ? (
          <Toggle
            summary={budgetSummary(data, () => { setOverOnly(true); setOpen(true); setShown(PAGE_SIZE); })}
            open={open}
            onToggle={() => setOpen(!open)}
            showLabel={`Show sites (${data.sites.length})`}
            hideLabel="Hide sites"
          />
        ) : budgetSummary(data, () => setOverOnly(true))}
        {open && (<>
        <PendingRequests items={data.siteRequests || []} onDone={onSaved} onError={onError} />
        {importing && (
          <s-box padding="base" border="base" borderRadius="base">
            <s-stack direction="block" gap="base">
              <s-text>Export first and use that file as the template. Change the amounts in Excel (keep the header row and the Site ID column), save as CSV, then choose it here. Blank cells remove that budget.</s-text>
              <s-drop-zone label="Budgets CSV" accept=".csv,text/csv" disabled={busy} onChange={onFile} />
              {busy && <s-text color="subdued">Importing…</s-text>}
            </s-stack>
          </s-box>
        )}
        <s-text color="subdued">Monthly budgets per site, goods only (ex GST and freight). Orders that would go over a site's budget come to you for approval.</s-text>
        <s-stack direction="inline" gap="base">
          <s-button variant="secondary" disabled={loading} onClick={() => onQuarter(data.quarter.prev)}>‹ Previous quarter</s-button>
          <s-button variant="primary" disabled={loading} onClick={() => onQuarter(data.quarter.next)}>Next quarter ›</s-button>
        </s-stack>
        {overOnly && (
          <s-banner tone="critical">
            Showing only the sites over budget in {data.thisMonth.label}.{' '}
            <s-link onClick={() => setOverOnly(false)}>Show all sites</s-link>
          </s-banner>
        )}
        {data.sites.length > 5 && (
          <s-text-field label="Search sites" value={search} onInput={(e) => { setSearch(e.currentTarget.value); setShown(PAGE_SIZE); }} />
        )}
        {matches.slice(0, shown).map((s) => (
          <Site key={s.id} site={s} data={data} onSaved={onSaved} onError={onError} />
        ))}
        {matches.length > shown && (
          <s-button variant="secondary" onClick={() => setShown(shown + PAGE_SIZE)}>Show more sites ({matches.length - shown} more)</s-button>
        )}
        {!matches.length && <s-text color="subdued">No sites match your search.</s-text>}
        </>)}
      </s-stack>
    </s-section>
  );
}

// "Request a new site": emailed to Clearchoice to add in Unleashed; once the site appears in the portal the
// site code, budget and site managers chosen here are applied automatically.
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'];

function RequestSite({ onDone, onError }) {
  const [f, setF] = useState({ siteName: '', address1: '', address2: '', suburb: '', state: 'NSW', postcode: '', siteCode: '', contactName: '', contactPhone: '', deliveryNotes: '', monthlyBudget: '' });
  const [people, setPeople] = useState([]);
  const [managers, setManagers] = useState(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('GET', '/customer/team').then((d) => setPeople((d.people || []).filter((p) => !p.locked))).catch(() => setPeople([]));
  }, []);
  const set = (k) => (e) => { const v = e.currentTarget.value; setF((prev) => ({ ...prev, [k]: v })); };
  function toggle(id, on) {
    setManagers((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  async function send() {
    setBusy(true);
    try {
      const r = await api('POST', '/customer/budgets', { action: 'request-site', request: { ...f, managerIds: [...managers] } });
      onDone(r.message);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  }
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-heading>Request a new site</s-heading>
        <s-text color="subdued">Clearchoice adds the site to your account (usually within a working day) and emails you when you can order for it.</s-text>
        <s-text-field label="Site name" value={f.siteName} onInput={set('siteName')} />
        <s-text-field label="Street address" value={f.address1} onInput={set('address1')} />
        <s-text-field label="Address line 2 (optional)" value={f.address2} onInput={set('address2')} />
        <s-grid gridTemplateColumns="1fr auto auto" gap="base">
          <s-text-field label="Suburb" value={f.suburb} onInput={set('suburb')} />
          <s-select label="State" value={f.state} onChange={set('state')}>
            {STATES.map((st) => <s-option key={st} value={st}>{st}</s-option>)}
          </s-select>
          <s-text-field label="Postcode" value={f.postcode} onInput={set('postcode')} maxLength={4} />
        </s-grid>
        <s-text-field label="Site code (your own reference, optional)" value={f.siteCode} onInput={set('siteCode')} />
        <s-grid gridTemplateColumns="1fr 1fr" gap="base">
          <s-text-field label="Site contact" required value={f.contactName} onInput={set('contactName')} />
          <s-phone-field label="Contact phone" required value={f.contactPhone} onInput={set('contactPhone')} />
        </s-grid>
        <s-text-area label="Delivery notes, e.g. dock, hours (optional)" value={f.deliveryNotes} onInput={set('deliveryNotes')} />
        <s-number-field label="Monthly budget, $ ex GST (optional)" min={0} step={1} value={f.monthlyBudget} onInput={set('monthlyBudget')} />
        {people.length > 0 && (
          <s-stack direction="block" gap="small-200">
            <s-text type="strong">Site managers who should order for it (optional)</s-text>
            {people.map((p) => (
              <s-checkbox key={p.id} label={`${p.name}${p.email ? ` (${p.email})` : ''}`} checked={managers.has(p.id)} onChange={(e) => toggle(p.id, e.currentTarget.checked)} />
            ))}
          </s-stack>
        )}
        <s-stack direction="inline" gap="base">
          <s-button variant="primary" loading={busy} onClick={send}>Send request</s-button>
        </s-stack>
      </s-stack>
    </s-box>
  );
}

function PendingRequests({ items, onDone, onError }) {
  if (!items.length) return null;
  async function cancel(id) {
    try {
      const r = await api('POST', '/customer/budgets', { action: 'cancel-request', requestId: id });
      onDone(r.message);
    } catch (e) { onError(e.message); }
  }
  return (
    <s-stack direction="block" gap="small-200">
      <s-text type="strong">New sites requested</s-text>
      {items.map((r) => (
        <s-box key={r.id} padding="small-200" border="base" borderRadius="base">
          <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
            <s-stack direction="block" gap="small-300">
              <s-text type="strong">{r.siteName}</s-text>
              <s-text color="subdued">{r.address} · requested {date(r.requested)} by {r.requestedBy}</s-text>
              <s-text color="subdued">Waiting for Clearchoice to add it</s-text>
            </s-stack>
            <s-link onClick={() => cancel(r.id)}>Cancel</s-link>
          </s-grid>
        </s-box>
      ))}
    </s-stack>
  );
}

const isOver = (s) => s.now.budget != null && s.now.ordered > s.now.budget;

// One-line budgets summary; "N over budget" is a link that opens the list showing just those sites.
function budgetSummary(data, onShowOver) {
  const withBudget = data.sites.filter((s) => s.now.budget != null);
  const over = data.sites.filter(isOver).length;
  const ordered = data.sites.reduce((t, s) => t + s.now.ordered, 0);
  const budget = withBudget.reduce((t, s) => t + s.now.budget, 0);
  return (
    <s-stack direction="inline" gap="small-300" alignItems="center">
      <s-text type="strong">{`${data.sites.length} site${data.sites.length === 1 ? '' : 's'}`}</s-text>
      {over ? (
        <>
          <s-text color="subdued">|</s-text>
          {/* Red warning, clickable: opens the list showing only the sites over budget. */}
          <s-clickable onClick={onShowOver} accessibilityLabel={`Show the ${over} sites over budget`}>
            <s-stack direction="inline" gap="small-400" alignItems="center">
              <s-icon type="alert-triangle-filled" tone="critical" size="small" />
              <s-text type="strong" tone="critical">{`${over} Over Budget`}</s-text>
            </s-stack>
          </s-clickable>
        </>
      ) : null}
      <s-text color="subdued">|</s-text>
      <s-text type="strong">{`${money(ordered)}${budget ? ` of ${money(budget)}` : ''} ordered in ${data.thisMonth.label}`}</s-text>
    </s-stack>
  );
}

function Site({ site, data, onSaved, onError }) {
  const [mode, setMode] = useState(''); // '' | 'edit' | 'close'
  const [values, setValues] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const now = site.now;
  const over = now.budget != null && now.ordered > now.budget;

  const [code, setCode] = useState(site.code || '');
  function startEdit() {
    setCode(site.code || '');
    const v = { default: site.default ?? '' };
    data.quarter.months.forEach((m, i) => { v[m.key] = site.months[i] ?? ''; });
    setValues(v);
    setMode('edit');
  }
  async function save() {
    setBusy(true);
    try {
      const out = {};
      for (const [k, v] of Object.entries(values)) out[k] = v === '' || v === null ? null : Number(v);
      await api('POST', '/customer/budgets', { action: 'save', site: site.id, values: out, siteCode: code });
      setMode('');
      onSaved(`Budgets saved for ${site.name}.`);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  }
  async function closeSite() {
    setBusy(true);
    try {
      await api('POST', '/customer/budgets', { action: 'close', site: site.id, reason });
      setMode('');
      onSaved(`${site.name} has been closed. Clearchoice has been told, and it's no longer available for ordering.`);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  }

  const left = over ? `Over by ${money(now.ordered - now.budget)}` : now.budget != null ? `${money(now.budget - now.ordered)} left` : null;
  return (
    <s-box padding="base" border="base" borderRadius="large">
      <s-stack direction="block" gap="base">
        {/* Icon tile | details | divider | actions (actions drop below the details on a phone). */}
        <s-grid gridTemplateColumns={SITE_COLS} gap="base" alignItems="center">
          <s-box background="subdued" padding="small-100" borderRadius="base">
            <s-icon type="store" />
          </s-box>
          <s-stack direction="block" gap="small-200">
            <s-grid gridTemplateColumns="1fr auto" gap="small-200" alignItems="start">
              <s-stack direction="block" gap="small-400">
                <s-text type="strong">{site.name}{site.code ? ` - ${site.code}` : ''}</s-text>
                <s-text>
                  {now.budget == null
                    ? `${data.thisMonth.label}: no budget set · ${money(now.ordered)} ordered`
                    : `${data.thisMonth.label}: ${money(now.ordered)} of ${money(now.budget)} ordered`}
                </s-text>
              </s-stack>
              {left ? <s-badge tone={over ? 'critical' : 'neutral'}>{left}</s-badge> : <s-text />}
            </s-grid>
            {now.budget != null && (
              <s-progress value={Math.min(now.ordered, now.budget)} max={now.budget || 1} tone={over ? 'critical' : 'auto'} accessibilityLabel="Budget used this month" />
            )}
            {now.awaiting ? <s-text color="subdued">{`${money(now.awaiting)} waiting for approval`}</s-text> : null}
            {/* Labels in bold, amounts in the normal (black) text colour. */}
            <s-paragraph>
              <s-text type="strong">Every month:</s-text> <s-text color="base">{site.default == null ? 'not set' : money(site.default)}</s-text>
              {data.quarter.months.map((m, i) => (
                <Fragment key={m.key}>
                  {' • '}
                  <s-text type="strong">{m.label}:</s-text> <s-text color="base">{site.effective[i] == null ? '–' : money(site.effective[i])}</s-text>
                </Fragment>
              ))}
            </s-paragraph>
          </s-stack>
          <s-divider direction="block" />
          {!mode ? (
            <s-stack direction="block" gap="base">
              <s-stack direction="inline" gap="small-300" alignItems="center">
                <s-icon type="edit" size="small" />
                <s-link onClick={startEdit}>Edit budget</s-link>
              </s-stack>
              <s-stack direction="inline" gap="small-300" alignItems="center">
                <s-icon type="disabled" size="small" />
                <s-link onClick={() => setMode('close')}>We no longer use this site</s-link>
              </s-stack>
            </s-stack>
          ) : (
            <s-text />
          )}
        </s-grid>

        {mode === 'edit' && (
          <s-stack direction="block" gap="base">
            <s-text-field label="Site code (your own reference for this site, optional)" value={code} onInput={(e) => setCode(e.currentTarget.value)} />
            <s-number-field label="Every month ($ ex GST)" min={0} step={1} value={values.default} onInput={(e) => setValues({ ...values, default: e.currentTarget.value })} />
            {data.quarter.months.map((m) => (
              <s-number-field key={m.key} label={`${m.label} only (blank = every month)`} min={0} step={1} value={values[m.key]} onInput={(e) => setValues({ ...values, [m.key]: e.currentTarget.value })} />
            ))}
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" loading={busy} onClick={save}>Save budgets</s-button>
              <s-button variant="secondary" disabled={busy} onClick={() => setMode('')}>Cancel</s-button>
            </s-stack>
          </s-stack>
        )}

        {mode === 'close' && (
          <s-stack direction="block" gap="base">
            <s-banner tone="warning">Close {site.name}? It will no longer be available for ordering, and Clearchoice will be asked to mark it obsolete. Past orders stay in your history.</s-banner>
            <s-text-area label="Reason (optional)" value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
            <s-stack direction="inline" gap="base">
              <s-button tone="critical" loading={busy} onClick={closeSite}>Close this site</s-button>
              <s-button variant="secondary" disabled={busy} onClick={() => setMode('')}>Cancel</s-button>
            </s-stack>
          </s-stack>
        )}

      </s-stack>
    </s-box>
  );
}

// Layouts: wide screens first, then (after the comma) what a phone gets. Needs an <s-query-container> above.
const TWO_COLS = '@container (inline-size < 600px) 1fr, 1fr 1fr';
const HEADER_COLS = '@container (inline-size < 600px) 1fr, 1fr auto';
const SITE_COLS = '@container (inline-size < 600px) auto 1fr, auto 1fr auto auto';

// A clickable summary card with an icon tile (Year summary, Order history).
function Card({ icon, title, sub, lines, active, onClick }) {
  return (
    <s-clickable onClick={onClick} accessibilityLabel={`${active ? 'Hide' : 'Show'} ${title}`}>
      <s-box padding="base" border="base" borderRadius="large" blockSize="100%">
        <s-grid gridTemplateColumns="auto 1fr auto" gap="base" alignItems="center">
          <s-box background="subdued" padding="small-100" borderRadius="base">
            <s-icon type={icon} />
          </s-box>
          <s-stack direction="block" gap="small-400">
            <s-text type="strong">{title}</s-text>
            {sub ? <s-text color="subdued">{sub}</s-text> : null}
            {lines}
          </s-stack>
          <s-icon type={active ? 'chevron-down' : 'chevron-right'} />
        </s-grid>
      </s-box>
    </s-clickable>
  );
}

function YearCard({ data, active, onClick }) {
  const y = data.year;
  return (
    <Card
      icon="calendar"
      title={`Year summary: ${period(y.label).name}`}
      sub={period(y.label).dates.replace('–', ' – ')}
      lines={<s-text type="strong">{`${money(y.totals.budget)} budget  |  ${money(y.totals.ordered)} ordered`}</s-text>}
      active={active}
      onClick={onClick}
    />
  );
}

function OrdersCard({ data, active, onClick }) {
  const total = data.orders.reduce((t, o) => t + o.goodsExGst, 0);
  const range = data.orderRange;
  return (
    <Card
      icon="order"
      title={`Order history: ${range ? 'chosen dates' : period(data.year.label).name}`}
      sub={`${data.orders.length}${data.orders.length === 200 ? '+' : ''} order${data.orders.length === 1 ? '' : 's'} · ${money(total)} ex GST`}
      active={active}
      onClick={onClick}
    />
  );
}

function SiteSelect({ data, onSite }) {
  return (
    <s-select label="Site" value={data.year.site ?? ''} onChange={(e) => onSite(e.currentTarget.value)}>
      <s-option value="">All sites</s-option>
      {data.sites.map((s) => <s-option key={s.id} value={s.id}>{s.name}</s-option>)}
    </s-select>
  );
}

// "Q2 FY2027 (Oct–Dec 2026)" → heading "Q2 FY2027" with the dates on their own line, so headings fit on a phone.
function period(label = '') {
  const m = /^(.*?)\s*\((.*)\)$/.exec(label);
  return m ? { name: m[1], dates: m[2] } : { name: label, dates: '' };
}

function Year({ data, loading, onFy, onSite }) {
  const y = data.year;
  return (
    <s-section heading={`Year summary: ${period(y.label).name}`}>
      <s-stack direction="block" gap="base">
        <s-text color="subdued">{period(y.label).dates}</s-text>
        {(<>
        <s-stack direction="inline" gap="base">
          <s-button variant="secondary" disabled={loading} onClick={() => onFy(y.prev)}>‹ Previous year</s-button>
          <s-button variant="secondary" disabled={loading} onClick={() => onFy(y.next)}>Next year ›</s-button>
        </s-stack>
        <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="end">
          <SiteSelect data={data} onSite={onSite} />
          {data.yearExportUrl ? <s-button href={data.yearExportUrl} target="_blank" variant="secondary">Export report</s-button> : <s-text />}
        </s-grid>
        <s-grid gridTemplateColumns="1fr auto auto" gap="small-200">
          <s-text type="strong">Month</s-text>
          <s-text type="strong">Budget</s-text>
          <s-text type="strong">Ordered</s-text>
          {y.months.map((m) => [
            <s-text key={`${m.key}a`}>{m.label}</s-text>,
            <s-text key={`${m.key}b`}>{m.budget ? money(m.budget) : '–'}</s-text>,
            <s-text key={`${m.key}c`} tone={m.budget && m.ordered > m.budget ? 'critical' : 'auto'}>{money(m.ordered)}</s-text>,
          ])}
          <s-text type="strong">Total</s-text>
          <s-text type="strong">{money(y.totals.budget)}</s-text>
          <s-text type="strong">{money(y.totals.ordered)}</s-text>
        </s-grid>
        <s-text color="subdued">Budget counts sites that have one; ordered counts orders sent to Clearchoice (including approved ones). Goods ex GST.</s-text>
        </>)}
      </s-stack>
    </s-section>
  );
}

function Orders({ data, onSites, onDates }) {
  const [open, setOpen] = useState(true);
  const [picking, setPicking] = useState(false);
  const [dating, setDating] = useState(false);
  const range = data.orderRange;
  const [from, setFrom] = useState(range?.from || '');
  const [to, setTo] = useState(range?.to || '');
  const [dateError, setDateError] = useState('');
  const total = data.orders.reduce((t, o) => t + o.goodsExGst, 0);
  const chosen = data.orderSites || [];
  const chosenNames = data.sites.filter((s) => chosen.includes(s.id)).map((s) => s.name);
  const scope = chosen.length
    ? `${chosen.length} site${chosen.length === 1 ? '' : 's'}`
    : data.year.site ? data.sites.find((s) => s.id === data.year.site)?.name ?? '' : '';
  function applyDates() {
    if (!from && !to) { setDateError('Choose a From date, a To date, or both.'); return; }
    if (from && to && from > to) { setDateError('The To date is before the From date.'); return; }
    setDateError('');
    setDating(false);
    setOpen(true);
    onDates(from, to);
  }
  function clearDates() {
    setFrom(''); setTo(''); setDateError(''); setDating(false);
    onDates('', '');
  }
  return (
    <s-section heading={`Order history: ${range ? 'chosen dates' : period(data.year.label).name}`}>
      <s-stack direction="block" gap="base">
        <s-text color="subdued">{range ? range.label : period(data.year.label).dates}{scope ? ` · ${scope}` : ''}</s-text>
        <s-text type="strong">{`${data.orders.length}${data.orders.length === 200 ? '+' : ''} order${data.orders.length === 1 ? '' : 's'} · ${money(total)} ex GST`}</s-text>
        <s-stack direction="inline" gap="base">
          {data.exportUrl && <s-button href={data.exportUrl} target="_blank" variant="secondary">Download CSV</s-button>}
          <s-button variant="secondary" onClick={() => { setPicking(!picking); setDating(false); }}>{picking ? 'Close site filter' : 'Filter by sites'}</s-button>
          <s-button variant="secondary" onClick={() => { setDating(!dating); setPicking(false); }}>{dating ? 'Close date filter' : 'Filter by date'}</s-button>
          {chosen.length > 0 && <s-button variant="secondary" onClick={() => onSites([])}>Clear site filter</s-button>}
          {range && <s-button variant="secondary" onClick={clearDates}>Clear dates</s-button>}
        </s-stack>
        {dating && (
          <s-box padding="base" border="base" borderRadius="base">
            <s-stack direction="block" gap="base">
              <s-text color="subdued">Show orders placed between these dates (either can be left blank). The CSV covers the same dates.</s-text>
              <s-grid gridTemplateColumns="1fr 1fr" gap="base">
                <s-date-field label="From" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
                <s-date-field label="To" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
              </s-grid>
              {dateError && <s-banner tone="critical">{dateError}</s-banner>}
              <s-stack direction="inline" gap="base">
                <s-button variant="primary" onClick={applyDates}>Show orders</s-button>
                {range && <s-button variant="secondary" onClick={clearDates}>Clear dates</s-button>}
              </s-stack>
            </s-stack>
          </s-box>
        )}
        {chosen.length > 0 && !picking && (
          <s-text color="subdued">Showing {chosenNames.slice(0, 5).join(', ')}{chosenNames.length > 5 ? ` and ${chosenNames.length - 5} more` : ''}. The CSV covers the same sites.</s-text>
        )}
        {picking && <SitePicker sites={data.sites} initial={chosen} onApply={(ids) => { setPicking(false); setOpen(true); onSites(ids); }} />}
        {open && (<>
        {!data.orders.length && <s-text color="subdued">No trade orders {range ? 'between these dates' : 'in this period'}.</s-text>}
        {data.orders.map((o) => (
          <s-box key={o.id} padding="small-200" border="base" borderRadius="base">
            <s-stack direction="block" gap="small-300">
              <s-text type="strong">{date(o.placed)} · {money(o.goodsExGst)}</s-text>
              <s-text>{o.site}</s-text>
              <s-text color="subdued">{o.so || o.reference} · {poLabel(o.po)} · {o.buyer}</s-text>
              <s-text color="subdued">{o.status}</s-text>
            </s-stack>
          </s-box>
        ))}
        {data.orders.length === 200 && <s-text color="subdued">Showing the latest 200. Download the CSV for all of them.</s-text>}
        </>)}
      </s-stack>
    </s-section>
  );
}

// Search and tick several sites (e.g. to narrow the order history and its CSV).
function SitePicker({ sites, initial, onApply }) {
  const [chosen, setChosen] = useState(() => new Set(initial));
  const [search, setSearch] = useState('');
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = sites.filter((s) => words.every((w) => `${s.name} ${s.code || ''}`.toLowerCase().includes(w)));
  const SHOW = 50;
  function toggle(id, on) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  function selectShown(on) {
    const next = new Set(chosen);
    matches.slice(0, SHOW).forEach((s) => (on ? next.add(s.id) : next.delete(s.id)));
    setChosen(next);
  }
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-text-field label="Search sites (name or site code)" value={search} onInput={(e) => setSearch(e.currentTarget.value)} />
        <s-stack direction="inline" gap="large" alignItems="center">
          <s-stack direction="inline" gap="base">
            <s-button variant="secondary" onClick={() => selectShown(true)}>Select all shown</s-button>
            <s-button variant="secondary" onClick={() => selectShown(false)}>Clear shown</s-button>
          </s-stack>
          <s-button variant="primary" onClick={() => onApply([...chosen])}>{chosen.size ? `Show ${chosen.size} site${chosen.size === 1 ? '' : 's'}` : 'Show all sites'}</s-button>
        </s-stack>
        <s-stack direction="block" gap="small-200">
          {matches.slice(0, SHOW).map((s) => (
            <s-checkbox key={s.id} label={`${s.name}${s.code ? ` (${s.code})` : ''}`} checked={chosen.has(s.id)} onChange={(e) => toggle(s.id, e.currentTarget.checked)} />
          ))}
          {matches.length > SHOW && <s-text color="subdued">Showing {SHOW} of {matches.length}. Search to find others.</s-text>}
          {!matches.length && <s-text color="subdued">No sites match your search.</s-text>}
        </s-stack>
      </s-stack>
    </s-box>
  );
}
