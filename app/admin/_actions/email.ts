"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { getResendConfig, renderBroadcastEmail, sendResendBatch, sendResendEmail } from "@/lib/resend";

const AUDIENCE = z.enum(["all", "paid", "free"]);

interface RecipientRow {
  user_id: string;
  email: string;
  full_name: string | null;
}

/** Kirim email uji coba ke email admin atau kirim massal ke segmen anggota AyoASN lewat Resend. */
export async function sendAdminBroadcastEmail(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const { configured, from } = getResendConfig();
  if (!configured) {
    return fail("RESEND_API_KEY belum diatur di environment server. Tambahkan terlebih dahulu untuk mengirim email.");
  }

  const intent = str(formData, "intent") || "test";
  const subject = str(formData, "subject");
  const body = str(formData, "body");
  if (!subject || subject.length > 200) return fail("Subjek email wajib diisi (maksimal 200 karakter).");
  if (!body || body.length > 20000) return fail("Isi pesan wajib diisi (maksimal 20.000 karakter).");

  if (intent === "test") {
    const testTo = str(formData, "test_email") || admin.user.email;
    if (!testTo) return fail("Email tujuan uji coba tidak ditemukan.");
    const rendered = renderBroadcastEmail({ name: admin.user.name, subject, body });
    const res = await sendResendEmail({
      to: testTo,
      subject: `[Uji Coba] ${subject}`,
      html: rendered.html,
      text: rendered.text,
    });
    if (!res.ok) return fail(`Gagal mengirim uji coba: ${res.error}`);
    return { ok: true, message: `Email uji coba berhasil dikirim ke ${testTo}.` };
  }

  if (formData.get("confirm_send") !== "on") {
    return fail("Centang kotak konfirmasi terlebih dahulu sebelum mengirim email.");
  }

  let audience: "all" | "paid" | "free" | "selected";
  let recipients: RecipientRow[];

  if (intent === "send_selected") {
    const selectedSet = new Set(
      formData
        .getAll("selected_email")
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean),
    );
    if (selectedSet.size === 0) {
      return fail("Centang minimal 1 alamat email pada daftar Belum / Gagal Terkirim.");
    }
    const { data: allData, error: allError } = await admin.supabase.rpc("admin_email_recipients", {
      p_audience: "all",
    });
    if (allError) return fail(allError);
    recipients = ((allData ?? []) as RecipientRow[]).filter((r) => selectedSet.has(r.email.toLowerCase()));
    audience = "selected";
  } else {
    const parsedAudience = AUDIENCE.safeParse(str(formData, "audience") || "all");
    if (!parsedAudience.success) return fail("Target penerima tidak valid.");
    audience = parsedAudience.data;

    const { data: recipientsData, error: recError } = await admin.supabase.rpc("admin_email_recipients", {
      p_audience: audience,
    });
    if (recError) return fail(recError);
    recipients = (recipientsData ?? []) as RecipientRow[];
  }

  if (recipients.length === 0) return fail("Tidak ada anggota dengan email valid pada pilihan ini.");

  const messages = recipients.map((r) => {
    const rendered = renderBroadcastEmail({ name: r.full_name, subject, body });
    return {
      to: r.email,
      subject,
      html: rendered.html,
      text: rendered.text,
    };
  });

  const result = await sendResendBatch(messages);
  const byEmail = new Map<string, RecipientRow>();
  for (const r of recipients) byEmail.set(r.email.toLowerCase(), r);

  const deliveries = result.results.map((item) => {
    const rec = byEmail.get(item.to.toLowerCase());
    return {
      user_id: rec?.user_id ?? null,
      email: item.to,
      full_name: rec?.full_name ?? null,
      status: item.status,
      error: item.error,
    };
  });

  await admin.supabase.rpc("admin_log_email_broadcast_with_deliveries", {
    p_subject: subject,
    p_body: body,
    p_audience: audience,
    p_from_email: from,
    p_total_recipients: recipients.length,
    p_sent_count: result.sentCount,
    p_failed_count: result.failedCount,
    p_last_error: result.lastError,
    p_deliveries: deliveries,
  });

  refresh();

  if (result.sentCount === 0) {
    return fail(`Pengiriman gagal (${result.failedCount} penerima): ${result.lastError ?? "kesalahan Resend"}`);
  }
  if (result.failedCount > 0) {
    return {
      ok: true,
      message: `Terkirim ke ${result.sentCount.toLocaleString("id-ID")} penerima, gagal ${result.failedCount.toLocaleString("id-ID")} (${result.lastError ?? "cek log Resend"}).`,
    };
  }
  return {
    ok: true,
    message: `Berhasil mengirim email ke ${result.sentCount.toLocaleString("id-ID")} penerima melalui ${from}.`,
  };
}
