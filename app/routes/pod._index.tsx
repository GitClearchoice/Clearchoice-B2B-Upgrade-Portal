import type { ActionFunctionArgs, LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { useEffect, useRef, useState } from "react";
import { checkPin, isDriver, loginCookie, logoutCookie, podConfigured } from "../pod-driver.server";

// Drivers' proof of delivery page: https://<app>/pod (save it to the phone's home screen).
// Sign in once with the driver PIN (POD_DRIVER_PIN), then per delivery: invoice number → check it's the
// right delivery → up to 3 photos → Send. Photos are shrunk on the phone before they're uploaded.

// The dev copy (Unleashed sandbox) is clearly marked, so nobody sends real deliveries to it by mistake.
const isTestSystem = () => !(process.env.SHOPIFY_APP_URL ?? "").includes("-live.");

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data?.test ? "TEST · Proof of delivery" : "Proof of delivery · Clearchoice" },
  { name: "robots", content: "noindex" },
  { name: "theme-color", content: "#e40046" },
  { name: "apple-mobile-web-app-capable", content: "yes" },
  { name: "mobile-web-app-capable", content: "yes" },
  { name: "apple-mobile-web-app-title", content: data?.test ? "POD TEST" : "POD" },
  { name: "application-name", content: data?.test ? "POD TEST" : "POD" },
];

// Home screen icon (white delivery van on Clearchoice red) and app name "POD" when drivers use
// "Add to Home Screen". Files in public/pod-app/ (not public/pod: a folder named like the page makes the server redirect /pod to /pod/).
export const links: LinksFunction = () => [
  { rel: "apple-touch-icon", sizes: "180x180", href: "/pod-app/icon-180.png" },
  { rel: "icon", type: "image/png", sizes: "32x32", href: "/pod-app/icon-32.png" },
  { rel: "icon", type: "image/svg+xml", href: "/pod-app/icon.svg" },
  { rel: "manifest", href: "/pod-app/manifest.webmanifest" },
];

export const loader = ({ request }: LoaderFunctionArgs) => ({ configured: podConfigured(), signedIn: isDriver(request), test: isTestSystem() });

export const action = async ({ request }: ActionFunctionArgs) => {
  const form = await request.formData();
  if (form.get("intent") === "logout") return new Response(null, { status: 303, headers: { Location: "/pod", "Set-Cookie": logoutCookie() } });
  const r = checkPin(request, String(form.get("pin") ?? ""));
  if (r === "ok") return new Response(null, { status: 303, headers: { Location: "/pod", "Set-Cookie": loginCookie() } });
  return { error: r === "locked" ? "Too many wrong PINs. Please wait 15 minutes, or ask the office for the PIN." : "That PIN isn't right." };
};

const RED = "#e40046";
const page: React.CSSProperties = { background: "#f4f4f4", minHeight: "100vh", margin: 0, padding: "1px 0", fontFamily: "Arial, Helvetica, sans-serif", color: "#222" };
const box: React.CSSProperties = { maxWidth: 520, margin: "12px auto", padding: "18px 16px", background: "#fff", borderRadius: 12, boxShadow: "0 2px 12px rgba(0,0,0,.08)" };
const input: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", marginTop: 6, padding: "12px 14px", fontSize: 18, border: "1px solid #999", borderRadius: 10 };
const label: React.CSSProperties = { display: "block", margin: "14px 0 0", fontSize: 15, fontWeight: 700 };
const btn = (primary: boolean, disabled = false): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 48, padding: "12px 24px", fontSize: 17, fontWeight: 700,
  color: primary ? "#fff" : "#222", background: primary ? RED : "#fff", border: primary ? `2px solid ${RED}` : "2px solid #222",
  borderRadius: 999, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.55 : 1,
});

/** Shrinks a phone photo to at most 1600px on its longest side, as a JPEG (keeps uploads small on mobile data). */
async function shrink(file: File): Promise<Blob> {
  const MAX = 1600;
  let source: CanvasImageSource & { width: number; height: number };
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  } catch {
    source = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That file isn't a photo"));
      img.src = URL.createObjectURL(file);
    });
  }
  const scale = Math.min(1, MAX / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The photo couldn't be read"))), "image/jpeg", 0.75));
}

type Found = { invoiceNumber: string | null; invoiceStatus: string | null; salesOrderNumber: string | null; customerName: string | null; deliveryName: string | null; portal: boolean; previous: number };
type Photo = { blob: Blob; url: string };

function TestBar() {
  return (
    <div style={{ background: "#111", color: "#fff", textAlign: "center", padding: "10px 12px", fontWeight: 700, fontSize: 15, letterSpacing: ".02em" }}>
      <span style={{ color: RED }}>TEST SYSTEM</span> – not for real deliveries. Drivers use clearchoice-b2b-live.onrender.com/pod
    </div>
  );
}

export default function PodPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";

  if (!data.configured) {
    return <div style={page}>{data.test && <TestBar />}<div style={box}><h1 style={{ color: RED, fontSize: 22, marginTop: 0 }}>Proof of delivery</h1><p>This page isn't set up yet. Please ask the Clearchoice office.</p></div></div>;
  }
  if (!data.signedIn) {
    return (
      <div style={page}>{data.test && <TestBar />}
        <div style={box}>
          <h1 style={{ color: RED, fontSize: 24, marginTop: 0 }}>Proof of delivery</h1>
          <p style={{ fontSize: 16 }}>Clearchoice drivers: enter the driver PIN. This phone stays signed in for 30 days.</p>
          <Form method="post">
            <label style={label}>
              Driver PIN
              <input name="pin" type="password" inputMode="numeric" autoComplete="current-password" required style={input} />
            </label>
            {result && "error" in result && <p style={{ color: RED, fontWeight: 700 }}>{result.error}</p>}
            <p><button type="submit" disabled={busy} style={btn(true, busy)}>Sign in</button></p>
          </Form>
        </div>
      </div>
    );
  }
  return <Driver test={data.test} />;
}

function Driver({ test }: { test: boolean }) {
  const [name, setName] = useState("");
  const [docket, setDocket] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { setName(localStorage.getItem("cc-pod-driver") ?? ""); } catch { /* private mode */ }
  }, []);
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function call(url: string, init?: RequestInit) {
    const r = await fetch(url, { credentials: "same-origin", ...init });
    const body = await r.json().catch(() => ({ error: "No answer from the server. Check your signal and try again." }));
    if (body.signIn) { window.location.reload(); throw new Error("Please sign in again"); }
    if (!r.ok) throw new Error(body.error || "Something went wrong. Please try again.");
    return body;
  }

  async function lookUp(e?: React.FormEvent) {
    e?.preventDefault();
    setError("");
    if (!name.trim()) { setError("Enter your name first."); return; }
    if (!docket.trim()) { setError("Enter the invoice or sales order number from the docket."); return; }
    try { localStorage.setItem("cc-pod-driver", name.trim()); } catch { /* ignore */ }
    setBusy("Checking…");
    try {
      setFound(await call(`/pod/lookup?n=${encodeURIComponent(docket)}`));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    const room = 3 - photos.length;
    if (room <= 0) { setError("You already have 3 photos. Remove one to take another."); return; }
    setBusy("Preparing photo…");
    try {
      const added: Photo[] = [];
      for (const f of Array.from(files).slice(0, room)) {
        const blob = await shrink(f);
        added.push({ blob, url: URL.createObjectURL(blob) });
      }
      setPhotos((prev) => [...prev, ...added].slice(0, 3));
      if (files.length > room) setError("Only 3 photos can be sent: the first ones were kept.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  }

  async function send() {
    if (!found) return;
    if (!photos.length) { setError("Take at least one photo."); return; }
    setError("");
    setBusy("Sending…");
    const form = new FormData();
    form.set("docket", found.invoiceNumber ?? found.salesOrderNumber ?? docket);
    form.set("driverName", name);
    form.set("note", note);
    photos.forEach((p, i) => form.append("photo", p.blob, `photo-${i + 1}.jpg`));
    try {
      const r = await call("/pod/send", { method: "POST", body: form });
      setDone(
        r.emailed
          ? r.toStaff
            ? "Sent. No customer email was found, so the Clearchoice office has been emailed the proof of delivery."
            : `Sent. ${r.emailed === 1 ? "1 person" : `${r.emailed} people`} at ${r.deliveryName ?? r.customerName ?? "the customer"} ${r.emailed === 1 ? "has" : "have"} been emailed the proof of delivery.`
          : "Saved. The email couldn't be sent just now; the office can resend it.",
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  function next() {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]); setFound(null); setDocket(""); setNote(""); setDone(null); setError("");
  }

  return (
    <div style={page}>{test && <TestBar />}
      <div style={box}>
        <h1 style={{ color: RED, fontSize: 24, margin: "0 0 4px" }}>Proof of delivery</h1>
        {done ? (
          <>
            <p style={{ fontSize: 18, fontWeight: 700, background: "#eef8ef", borderLeft: "5px solid #2e7d32", padding: "12px 14px" }}>{done}</p>
            <p><button type="button" onClick={next} style={btn(true)}>Next delivery</button></p>
          </>
        ) : !found ? (
          <form onSubmit={lookUp}>
            <label style={label}>
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} style={input} />
            </label>
            <label style={label}>
              Invoice or sales order number (on the docket)
              <input value={docket} onChange={(e) => setDocket(e.target.value)} placeholder="12345" autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text" style={input} />
              <span style={{ display: "block", fontWeight: 400, fontSize: 14, color: "#666", marginTop: 4 }}>Just the digits is fine (SI- and SO- numbers are the same order). Parked invoices work too.</span>
            </label>
            {error && <p style={{ color: RED, fontWeight: 700 }}>{error}</p>}
            <p><button type="submit" disabled={!!busy} style={btn(true, !!busy)}>{busy || "Find delivery"}</button></p>
          </form>
        ) : (
          <>
            <div style={{ background: "#f7f7f7", borderRadius: 10, padding: "12px 14px", margin: "10px 0", fontSize: 16 }}>
              <div style={{ fontSize: 14, color: "#666" }}>
                {[found.invoiceNumber && `Invoice ${found.invoiceNumber}${found.invoiceStatus && found.invoiceStatus !== "Completed" ? ` (${found.invoiceStatus.toLowerCase()})` : ""}`, found.salesOrderNumber && `Order ${found.salesOrderNumber}`].filter(Boolean).join(" · ")}
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, margin: "4px 0" }}>{found.deliveryName ?? "—"}</div>
              <div>{found.customerName}</div>
              {found.previous > 0 && <div style={{ color: RED, fontWeight: 700, marginTop: 6 }}>A proof of delivery was already sent for this delivery. Sending again adds another.</div>}
            </div>
            <p style={{ margin: "4px 0 12px" }}><button type="button" onClick={() => { setFound(null); setError(""); }} style={{ ...btn(false), minHeight: 40, padding: "8px 18px", fontSize: 15 }}>Not this one? Change number</button></p>

            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 8 }}>Photos ({photos.length} of 3)</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, margin: "8px 0" }}>
              {photos.map((p, i) => (
                <div key={p.url} style={{ position: "relative" }}>
                  <img src={p.url} alt={`Photo ${i + 1}`} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 8, display: "block" }} />
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPhotos(photos.filter((x) => x !== p)); }}
                    style={{ position: "absolute", top: 4, right: 4, width: 32, height: 32, borderRadius: 999, border: 0, background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 18, cursor: "pointer" }}>×</button>
                </div>
              ))}
            </div>
            {photos.length < 3 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "8px 0 4px" }}>
                <button type="button" disabled={!!busy} onClick={() => camera.current?.click()} style={btn(false, !!busy)}>Take photo</button>
                <button type="button" disabled={!!busy} onClick={() => gallery.current?.click()} style={btn(false, !!busy)}>Choose from phone</button>
                <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => addFiles(e.target.files)} />
                <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
              </div>
            )}
            <label style={label}>
              Note (optional)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. Left at loading dock 2" style={input} />
            </label>
            {error && <p style={{ color: RED, fontWeight: 700 }}>{error}</p>}
            <p><button type="button" disabled={!!busy || !photos.length} onClick={send} style={btn(true, !!busy || !photos.length)}>{busy || "Send proof of delivery"}</button></p>
          </>
        )}
        <Form method="post" style={{ marginTop: 24, borderTop: "1px solid #eee", paddingTop: 10 }}>
          <input type="hidden" name="intent" value="logout" />
          <button type="submit" style={{ background: "none", border: 0, color: "#666", textDecoration: "underline", fontSize: 14, cursor: "pointer", padding: 0 }}>Sign out of this phone</button>
        </Form>
      </div>
    </div>
  );
}
