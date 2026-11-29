import { useState } from 'preact/hooks';

// "Send feedback" on the Company Management page: problems and suggestions go to Clearchoice staff
// (saved in the app and emailed). Backend: /customer/feedback.
const APP_URL = 'https://clearchoice-b2b.onrender.com';

export function FeedbackLink({ page }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ tone: '', text: '' });

  async function send() {
    if (!kind) { setMsg({ tone: 'critical', text: 'Choose what your feedback is about.' }); return; }
    if (message.replace(/\s+/g, '').length < 5) { setMsg({ tone: 'critical', text: 'Please tell us a little more.' }); return; }
    setBusy(true);
    try {
      const token = await shopify.sessionToken.get();
      const res = await fetch(`${APP_URL}/customer/feedback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ kind, message, page }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Your feedback couldn\'t be sent. Please try again.');
      setMsg({ tone: 'success', text: data.message });
      setKind('');
      setMessage('');
      setOpen(false);
    } catch (e) {
      setMsg({ tone: 'critical', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <s-stack direction="block" gap="base">
      {!open && (
        <s-stack direction="inline" gap="base">
          <s-link onClick={() => { setOpen(true); setMsg({ tone: '', text: '' }); }}>Found a problem or have a suggestion? Send feedback</s-link>
        </s-stack>
      )}
      {msg.text && <s-banner tone={msg.tone}>{msg.text}</s-banner>}
      {open && (
        <s-box padding="base" border="base" borderRadius="base">
          <s-stack direction="block" gap="base">
            <s-text type="strong">Send us feedback</s-text>
            <s-text color="subdued">Found something wrong, or have an idea to make ordering easier? Tell us and our team will look at it.</s-text>
            <s-select label="What's it about?" value={kind} onChange={(e) => setKind(e.currentTarget.value)}>
              <s-option value="">Choose…</s-option>
              <s-option value="problem">Something's not right</s-option>
              <s-option value="suggestion">Suggestion</s-option>
              <s-option value="other">Other</s-option>
            </s-select>
            <s-text-area label="Your feedback" rows={5} maxLength={4000} value={message} onInput={(e) => setMessage(e.currentTarget.value)} />
            <s-stack direction="inline" gap="base">
              <s-button variant="primary" loading={busy} onClick={send}>Send feedback</s-button>
              <s-button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</s-button>
            </s-stack>
          </s-stack>
        </s-box>
      )}
    </s-stack>
  );
}
