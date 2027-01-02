import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import {
  EmailDeliveryPanels,
  type SentRecipientItem,
  type UnsentRecipientItem,
} from "@/components/admin/EmailDeliveryPanels";
import { Badge, Card, EmptyState, Field, formatDate, inputClass, Notice, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { getResendConfig } from "@/lib/resend";
import { createClient } from "@/lib/supabase/server";
import { sendAdminBroadcastEmail } from "../_actions/email";

export const metadata: Metadata = { title: "Kirim Email Bulk" };

interface AudienceCounts {
  all: number;
  paid: number;
  free: number;
}

interface BroadcastRow {
  id: string;
  subject: string;
  audience: "all" | "paid" | "free" | "selected";
  from_email: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  last_error: string | null;
  created_at: string;
}

interface DeliverySummary {
  total_sent_emails: number;
  sent_list: SentRecipientItem[];
  unsent_list: UnsentRecipientItem[];
}

const AUDIENCE_LABEL: Record<"all" | "paid" | "free" | "selected", string> = {
  all: "Semua Anggota",
  paid: "Sudah Pernah Transaksi",
  free: "Belum Pernah Transaksi",
  selected: "Email Tercentang",
};

export default async function AdminEmailPage() {
  const me = await requireAdmin();
  const { configured, from } = getResendConfig();

  const supabase = await createClient();
  const [{ data: countsData }, { data: summaryData }, { data: historyData, error: historyError }] = await Promise.all([
    supabase.rpc("admin_email_audience_counts"),
    supabase.rpc("admin_email_delivery_summary"),
    supabase
      .from("email_broadcasts")
      .select("id, subject, audience, from_email, total_recipients, sent_count, failed_count, last_error, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const counts = (countsData ?? { all: 0, paid: 0, free: 0 }) as AudienceCounts;
  const summary = (summaryData ?? { total_sent_emails: 0, sent_list: [], unsent_list: [] }) as DeliverySummary;
  const broadcasts = (historyData ?? []) as BroadcastRow[];

  return (
    <>
      <PageHeader
        title="Kirim Email Bulk"
        description="Kirim pengumuman, promo, atau info Tryout Akbar ke anggota AyoASN menggunakan Resend."
      />

      {!configured && (
        <div className="mb-6">
          <Notice tone="error">
            <strong>RESEND_API_KEY</strong> belum ditemukan di environment server. Tambahkan{" "}
            <code className="rounded bg-red-100 px-1 py-0.5 text-xs">RESEND_API_KEY</code> (dan opsional{" "}
            <code className="rounded bg-red-100 px-1 py-0.5 text-xs">RESEND_FROM_EMAIL</code>) di{" "}
            <code className="rounded bg-red-100 px-1 py-0.5 text-xs">.env</code> / konfigurasi hosting lalu restart server.
          </Notice>
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2">
        <Badge tone={configured ? "green" : "red"}>{configured ? "Resend aktif" : "API key belum diatur"}</Badge>
        <Badge tone="brand">Pengirim: {from}</Badge>
        <Badge tone="slate">Semua anggota: {counts.all.toLocaleString("id-ID")}</Badge>
        <Badge tone="green">Pernah transaksi: {counts.paid.toLocaleString("id-ID")}</Badge>
        <Badge tone="amber">Belum transaksi: {counts.free.toLocaleString("id-ID")}</Badge>
        <Badge tone="green">Terkirim: {summary.total_sent_emails.toLocaleString("id-ID")} email</Badge>
        <Badge tone="amber">Belum/gagal: {summary.unsent_list.length.toLocaleString("id-ID")} alamat</Badge>
      </div>

      <div className="space-y-6">
        <Card>
          <h2 className="mb-1 font-semibold">Tulis Email Massal</h2>
          <p className="mb-4 text-sm text-slate-500">
            Gunakan <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">{"{{nama}}"}</code> jika ingin menyapa nama
            masing-masing anggota secara otomatis (bila nama kosong akan diganti &ldquo;Pejuang ASN&rdquo;). Tautan{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">https://...</code> otomatis menjadi link aktif.
          </p>

          <ActionForm action={sendAdminBroadcastEmail} className="space-y-4">
            <Field label="Target penerima" htmlFor="audience">
              <select id="audience" name="audience" defaultValue="all" className={inputClass}>
                <option value="all">Semua Anggota ({counts.all.toLocaleString("id-ID")} email)</option>
                <option value="paid">Sudah Pernah Transaksi ({counts.paid.toLocaleString("id-ID")} email)</option>
                <option value="free">Belum Pernah Transaksi ({counts.free.toLocaleString("id-ID")} email)</option>
              </select>
            </Field>

            <Field label="Subjek email" htmlFor="subject">
              <input
                id="subject"
                name="subject"
                type="text"
                required
                maxLength={200}
                placeholder="Contoh: Pendaftaran Tryout Akbar Batch #3 Sudah Dibuka!"
                className={inputClass}
              />
            </Field>

            <Field label="Isi pesan" htmlFor="body" hint="Pisahkan paragraf dengan Enter dua kali.">
              <textarea
                id="body"
                name="body"
                rows={9}
                required
                maxLength={20000}
                placeholder={`Halo {{nama}},\n\nPendaftaran Tryout Akbar SKD Batch #3 di AyoASN sudah dibuka!\n\nDaftar sekarang di https://ayoasn.com/toakbar`}
                className={inputClass}
              />
            </Field>

            <Field
              label="Email tujuan uji coba"
              htmlFor="test_email"
              hint="Hanya dipakai saat menekan tombol Kirim Uji Coba."
            >
              <input
                id="test_email"
                name="test_email"
                type="email"
                defaultValue={me.email ?? ""}
                placeholder="email@contoh.com"
                className={inputClass}
              />
            </Field>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-sm text-amber-950">
              <input type="checkbox" name="confirm_send" className="size-4 accent-brand-600" />
              <span>Saya sudah cek isi &amp; subjek email (atau mengirim uji coba) dan siap mengirim ke seluruh penerima terpilih.</span>
            </label>

            <div className="flex flex-wrap gap-2 pt-1">
              <SubmitButton name="intent" value="test" variant="secondary" pendingText="Mengirim uji coba…">
                Kirim Uji Coba
              </SubmitButton>
              <SubmitButton name="intent" value="send" variant="primary" pendingText="Mengirim email massal…">
                Kirim ke Semua Penerima
              </SubmitButton>
            </div>

            <EmailDeliveryPanels
              totalSentEmails={summary.total_sent_emails}
              sentList={summary.sent_list}
              unsentList={summary.unsent_list}
            />
          </ActionForm>
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold">Riwayat Pengiriman</h2>
          <p className="mb-4 text-sm text-slate-500">20 pengiriman email massal terakhir.</p>

          {historyError && <Notice tone="error">Gagal memuat riwayat pengiriman.</Notice>}
          {!historyError && broadcasts.length === 0 && <EmptyState>Belum ada email massal yang dikirim.</EmptyState>}

          {!historyError && broadcasts.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    <th className="py-2.5 pr-4">Waktu</th>
                    <th className="py-2.5 pr-4">Subjek</th>
                    <th className="py-2.5 pr-4">Target</th>
                    <th className="py-2.5 pr-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {broadcasts.map((b) => (
                    <tr key={b.id} className="align-top">
                      <td className="py-3 pr-4 text-xs whitespace-nowrap text-slate-600">
                        {formatDate(b.created_at, true)}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">{b.subject}</div>
                        <div className="text-xs text-slate-500">Dari: {b.from_email}</div>
                        {b.last_error && <div className="mt-1 text-xs text-red-600">Error: {b.last_error}</div>}
                      </td>
                      <td className="py-3 pr-4 text-xs whitespace-nowrap text-slate-700">
                        {AUDIENCE_LABEL[b.audience]}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <Badge tone={b.failed_count > 0 ? "amber" : "green"}>
                          {b.sent_count.toLocaleString("id-ID")}/{b.total_recipients.toLocaleString("id-ID")} terkirim
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
