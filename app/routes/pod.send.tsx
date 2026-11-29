import type { ActionFunctionArgs } from "react-router";
import { isDriver, jsonReply } from "../pod-driver.server";
import { PodError, createPod } from "../pod.server";
import { MAX_PHOTOS } from "../../src/pod/pod.ts";
import { UnleashedError } from "../../src/unleashed/client.ts";

// POST /pod/send (multipart: docket, driverName, note, photo × 1–3) from the driver page.
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return jsonReply({ error: "POST only" }, 405);
  if (!isDriver(request)) return jsonReply({ error: "Please sign in again", signIn: true }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > 20 * 1024 * 1024) return jsonReply({ error: "The photos are too large. Please take them again." }, 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonReply({ error: "The photos didn't arrive. Please try again." }, 400);
  }
  const files = form.getAll("photo").filter((f): f is File => typeof f !== "string").slice(0, MAX_PHOTOS + 1);
  try {
    const photos = await Promise.all(files.map(async (f) => new Uint8Array(await f.arrayBuffer())));
    const r = await createPod({ docket: form.get("docket"), kind: form.get("kind"), driverName: form.get("driverName"), note: form.get("note"), photos });
    return jsonReply({ ok: true, ...r });
  } catch (e) {
    if (e instanceof PodError) return jsonReply({ error: e.message }, 400);
    console.error(`[pod] send: ${(e as Error).stack}`);
    const msg = e instanceof UnleashedError ? "Unleashed didn't answer. Please try again in a minute." : "Sorry, the proof of delivery couldn't be sent. Please try again.";
    return jsonReply({ error: msg }, 502);
  }
};

export const loader = () => jsonReply({ error: "POST only" }, 405);
