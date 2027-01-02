// Pengiriman email massal melalui Resend REST API (https://resend.com/docs/api-reference/emails/send-batch-emails).
import { SITE_URL } from "@/lib/env";

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_BATCH_URL = "https://api.resend.com/emails/batch";
const BATCH_LIMIT = 100;
const BATCH_DELAY_MS = 550;

export const DEFAULT_FROM_EMAIL = "AyoASN <halo@ayoasn.com>";

export function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM_EMAIL ?? "").trim() || DEFAULT_FROM_EMAIL;
  return { apiKey, from, configured: Boolean(apiKey) };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function linkify(escaped: string): string {
  return escaped.replace(/https?:\/\/[^\s<]+/g, (url) => {
    const clean = url.replace(/[.,);!?]+$/, "");
    const suffix = url.slice(clean.length);
    return `<a href="${clean}" style="color:#1d4ed8;text-decoration:underline">${clean}</a>${suffix}`;
  });
}

/** Personalisasi {{nama}} lalu ubah teks biasa menjadi HTML email bermerek AyoASN + versi teks polos. */
export function renderBroadcastEmail(input: {
  name: string | null;
  subject: string;
  body: string;
}): { html: string; text: string } {
  const displayName = input.name?.trim() || "Pejuang ASN";
  const personalized = input.body.replaceAll("{{nama}}", displayName);
  const paragraphs = personalized
    .replaceAll("\r\n", "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.65;color:#1e293b">${linkify(escapeHtml(p)).replaceAll("\n", "<br/>")}</p>`)
    .join("");

  const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
      <tr>
        <td style="background:#0f2e6b;padding:20px 24px">
          <a href="${SITE_URL}" style="color:#ffffff;font-size:18px;font-weight:800;text-decoration:none;letter-spacing:-0.02em">AyoASN</a>
          <span style="display:block;color:#cbd5e1;font-size:12px;margin-top:2px">Simulasi CAT SKD CPNS</span>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;font-size:15px">
          ${paragraphs}
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5">
          Email ini dikirim secara otomatis dari <strong>halo@ayoasn.com</strong> untuk anggota terdaftar AyoASN (mohon tidak membalas email ini).<br/>
          Kunjungi <a href="${SITE_URL}" style="color:#1d4ed8;text-decoration:none">${SITE_URL}</a>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${personalized}\n\n---\nEmail ini dikirim otomatis dari halo@ayoasn.com (mohon tidak membalas email ini).\nAyoASN (${SITE_URL})`;
  return { html, text };
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postResend(url: string, apiKey: string, payload: unknown): Promise<{ ok: boolean; status: number; message?: string }> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (res.ok) return { ok: true, status: res.status };
  let message = `HTTP ${res.status}`;
  try {
    const json = (await res.json()) as { message?: string; name?: string };
    if (json.message) message = json.message;
  } catch {
    // abaikan body non-JSON
  }
  return { ok: false, status: res.status, message };
}

/** Kirim 1 email (mis. uji coba ke email admin). */
export async function sendResendEmail(message: EmailMessage): Promise<{ ok: true } | { ok: false; error: string }> {
  const { apiKey, from, configured } = getResendConfig();
  if (!configured) return { ok: false, error: "RESEND_API_KEY belum diatur di environment server." };

  const res = await postResend(RESEND_API_URL, apiKey, {
    from,
    to: [message.to],
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
  if (!res.ok) return { ok: false, error: res.message ?? "Gagal mengirim email lewat Resend." };
  return { ok: true };
}

export interface BatchItemResult {
  to: string;
  status: "sent" | "failed";
  error: string | null;
}

/** Kirim banyak email sekaligus dalam batch 100 penerima per request Resend. */
export async function sendResendBatch(messages: EmailMessage[]): Promise<{
  sentCount: number;
  failedCount: number;
  lastError: string | null;
  results: BatchItemResult[];
}> {
  const { apiKey, from, configured } = getResendConfig();
  if (!configured) {
    const err = "RESEND_API_KEY belum diatur di environment server.";
    return {
      sentCount: 0,
      failedCount: messages.length,
      lastError: err,
      results: messages.map((m) => ({ to: m.to, status: "failed", error: err })),
    };
  }

  let sentCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;
  const results: BatchItemResult[] = [];

  for (let i = 0; i < messages.length; i += BATCH_LIMIT) {
    const chunk = messages.slice(i, i + BATCH_LIMIT);
    const payload = chunk.map((m) => ({
      from,
      to: [m.to],
      subject: m.subject,
      html: m.html,
      text: m.text,
    }));

    let res = await postResend(RESEND_BATCH_URL, apiKey, payload);
    if (!res.ok && res.status === 429) {
      await sleep(1200);
      res = await postResend(RESEND_BATCH_URL, apiKey, payload);
    }

    if (res.ok) {
      sentCount += chunk.length;
      for (const m of chunk) results.push({ to: m.to, status: "sent", error: null });
    } else {
      const err = res.message ?? `HTTP ${res.status}`;
      failedCount += chunk.length;
      lastError = err;
      for (const m of chunk) results.push({ to: m.to, status: "failed", error: err });
    }

    if (i + BATCH_LIMIT < messages.length) {
      await sleep(BATCH_DELAY_MS);
    }
  }

  return { sentCount, failedCount, lastError, results };
}
