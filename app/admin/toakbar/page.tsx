import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { ParticipantShareActions } from "@/components/admin/ParticipantShareActions";
import { SectionProgress } from "@/components/admin/SectionProgress";
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  Field,
  formatDate,
  inputClass,
  Notice,
  PageHeader,
  Pagination,
} from "@/components/admin/ui";
import { pageParam, param } from "@/lib/admin/queries";
import type { SectionStatus } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import { SITE_URL } from "@/lib/env";
import { formatEventDate, formatEventTime, getEventAccess, getEventStatus, listToAkbarBatches, TO_AKBAR_ID, toWibInput } from "@/lib/events";
import { rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { autofillPackage, setPackagePublished } from "../_actions/packages";
import { createNextToAkbarBatch, createToAkbarPackage, saveToAkbarSettings } from "../_actions/events";

export const metadata: Metadata = { title: "Tryout Akbar" };

const PHASE = {
  upcoming: { label: "Belum dibuka", tone: "amber" },
  open: { label: "Sedang berlangsung", tone: "green" },
  ended: { label: "Selesai", tone: "slate" },
} as const;

const ATTEMPT_STATUS = {
  in_progress: { label: "Sedang mengerjakan", tone: "amber" },
  submitted: { label: "Selesai", tone: "green" },
  expired: { label: "Waktu habis", tone: "slate" },
} as const;

const PAGE_SIZE = 25;

interface EventParticipant {
  user_id: string;
  email: string | null;
  full_name: string | null;
  registered_at: string;
  attempt_id: string | null;
  attempt_status: "in_progress" | "submitted" | "expired" | null;
}

export default async function ToAkbarAdminPage({ searchParams }: PageProps<"/admin/toakbar">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const page = pageParam(sp.page);
  const requestedBatch = param(sp.batch);

  const supabase = await createClient();
  const batches = await listToAkbarBatches(supabase);
  const selectedBatch =
    batches.find((b) => b.id === requestedBatch) ?? batches[batches.length - 1] ?? null;
  const eventId = selectedBatch?.id ?? TO_AKBAR_ID;
  const nextBatchNum = (batches[batches.length - 1]?.batch_number ?? 1) + 1;

  const [ev, access, { data: event }, { data: regData, error: regError }] = await Promise.all([
    getEventStatus(supabase, eventId),
    getEventAccess(supabase, eventId),
    supabase.from("events").select("package_slug").eq("id", eventId).maybeSingle(),
    supabase.rpc("admin_list_event_registrations", {
      p_event_id: eventId,
      p_search: q || null,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
  ]);
  if (!ev || !event) {
    return (
      <>
        <PageHeader title="Tryout Akbar" />
        <Notice tone="error">Data acara belum ada. Jalankan migrasi database Tryout Akbar terlebih dahulu.</Notice>
      </>
    );
  }

  // Paket dibaca langsung (admin), termasuk yang belum terbit.
  const { data: pkg } = await supabase
    .from("packages")
    .select("id, title, is_published")
    .eq("slug", event.package_slug)
    .maybeSingle();
  const sections = pkg
    ? (((await supabase.rpc("admin_package_status", { p_package_id: pkg.id })).data ?? []) as SectionStatus[])
    : [];
  const complete = sections.length > 0 && sections.every((s) => s.assigned >= s.question_count);

  const start = toWibInput(ev.starts_at);
  const end = toWibInput(ev.ends_at);
  const until = toWibInput(ev.discount_until);
  const pricingBundle = access.forSale[0] ?? null;
  const earlyUntil = toWibInput(pricingBundle?.earlyBirdUntil ?? null);
  const phase = PHASE[ev.phase];
  const { total: totalParticipants = 0, participants = [] } = (regData ?? {}) as {
    total?: number;
    participants?: EventParticipant[];
  };
  const pageCount = Math.max(1, Math.ceil(totalParticipants / PAGE_SIZE));
  const scheduleText = `${formatEventDate(ev.starts_at)}, ${formatEventTime(ev.starts_at)}–${formatEventTime(ev.ends_at)} WIB`;
  const simulationUrl = `${SITE_URL}/toakbar/mulai?batch=${encodeURIComponent(ev.id)}`;
  const publicBatchHref = `/toakbar?batch=${encodeURIComponent(ev.id)}`;
  const hrefFor = (p: number) => {
    const qs = new URLSearchParams();
    qs.set("batch", ev.id);
    if (q) qs.set("q", q);
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `/admin/toakbar?${s}#peserta` : "/admin/toakbar#peserta";
  };

  return (
    <>
      <PageHeader
        title="Tryout Akbar"
        description="Kelola serial batch Tryout Akbar. Setiap batch memakai template jadwal, kuota, diskon, dan paket soal yang sama."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link href={publicBatchHref} target="_blank" className="text-sm font-medium text-brand-600 hover:underline">
              Lihat halaman /toakbar ↗
            </Link>
            <ActionForm action={createNextToAkbarBatch}>
              <SubmitButton pendingText="Membuat batch…" variant="primary">
                + Tambah Batch #{nextBatchNum}
              </SubmitButton>
            </ActionForm>
          </div>
        }
      />

      {batches.length > 0 && (
        <nav aria-label="Pilih batch Tryout Akbar" className="mb-5 flex flex-wrap gap-2">
          {batches.map((b) => {
            const active = b.id === ev.id;
            return (
              <Link
                key={b.id}
                href={`/admin/toakbar?batch=${encodeURIComponent(b.id)}`}
                aria-current={active ? "page" : undefined}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                  active
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Batch #{b.batch_number}
              </Link>
            );
          })}
        </nav>
      )}

      <ul className="mb-6 flex flex-wrap gap-2">
        <li>
          <Badge tone="brand">Batch #{selectedBatch?.batch_number ?? 1}</Badge>
        </li>
        <li>
          <Badge tone={phase.tone}>{phase.label}</Badge>
        </li>
        <li>
          <Badge tone="brand">
            {ev.registered.toLocaleString("id-ID")}/{ev.quota.toLocaleString("id-ID")} peserta terdaftar
          </Badge>
        </li>
        <li>
          <Badge tone={ev.package_id ? "green" : "red"}>{ev.package_id ? "✓ Paket siap" : "Paket belum siap"}</Badge>
        </li>
      </ul>

      <div className="space-y-6">
        <Card>
          <h2 className="mb-1 font-semibold">Paket soal</h2>
          <p className="mb-4 text-sm text-slate-500">
            Paket SKD 110 soal (TWK 30, TIU 35, TKP 45; 100 menit; soal & opsi diacak) diambil otomatis dari Bank Soal,
            mengutamakan soal yang belum atau jarang terpakai. Paket ini tidak tampil di katalog: peserta hanya bisa
            mengerjakannya lewat halaman /toakbar, setelah mendaftar, di jam pelaksanaan.
          </p>
          {!pkg ? (
            <ActionForm action={createToAkbarPackage.bind(null, ev.id)}>
              <SubmitButton pendingText="Membuat paket…">Buat paket dari Bank Soal</SubmitButton>
            </ActionForm>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{pkg.title}</span>
                <Badge tone={pkg.is_published ? "green" : "amber"}>{pkg.is_published ? "Terbit" : "Draf"}</Badge>
              </div>
              <SectionProgress sections={sections} />
              {!pkg.is_published && (
                <Notice tone="info">
                  {complete
                    ? "Soal sudah lengkap. Terbitkan paket agar bisa dikerjakan saat acara dibuka."
                    : "Soal belum lengkap. Tambah soal ke Bank Soal lalu isi otomatis, atau pasang soal secara manual."}
                </Notice>
              )}
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/admin/paket/${pkg.id}/soal`}
                  className="inline-flex items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                >
                  Kelola soal
                </Link>
                <Link
                  href={`/admin/paket/${pkg.id}`}
                  className="inline-flex items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                >
                  Edit paket
                </Link>
                {!complete && (
                  <ActionButton action={autofillPackage.bind(null, pkg.id)} variant="secondary">
                    Isi otomatis dari Bank Soal
                  </ActionButton>
                )}
                {!pkg.is_published && complete && (
                  <ActionButton action={setPackagePublished.bind(null, pkg.id, true)} variant="primary">
                    Terbitkan
                  </ActionButton>
                )}
              </div>
            </div>
          )}
        </Card>

        <ActionForm action={saveToAkbarSettings.bind(null, ev.id)}>
          <Card>
            <h2 className="mb-1 font-semibold">Jadwal & kuota</h2>
            <p className="mb-4 text-sm text-slate-500">
              Semua waktu dalam WIB. Saat ini: {formatEventDate(ev.starts_at)}, {formatEventTime(ev.starts_at)}–
              {formatEventTime(ev.ends_at)} WIB. Peserta yang mulai sebelum jam tutup tetap bisa menyelesaikan waktunya.
            </p>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Tanggal pelaksanaan" htmlFor="date">
                <input id="date" name="date" type="date" required defaultValue={start.date} className={inputClass} />
              </Field>
              <Field label="Jam buka (WIB)" htmlFor="start_time">
                <input id="start_time" name="start_time" type="time" required defaultValue={start.time} className={inputClass} />
              </Field>
              <Field label="Jam tutup (WIB)" htmlFor="end_time">
                <input id="end_time" name="end_time" type="time" required defaultValue={end.time} className={inputClass} />
              </Field>
              <Field label="Kuota peserta" htmlFor="quota" hint={`Terdaftar: ${ev.registered}`}>
                <input
                  id="quota"
                  name="quota"
                  type="number"
                  min={Math.max(1, ev.registered)}
                  required
                  defaultValue={ev.quota}
                  className={inputClass}
                />
              </Field>
            </div>

            <h2 className="mt-6 mb-1 font-semibold">Syarat ikut</h2>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="bundle_only"
                defaultChecked={access.bundleOnly}
                className="mt-0.5 size-4 accent-brand-600"
              />
              <span>
                Khusus pembeli paket (pendaftaran gratis ditutup)
                <span className="block text-slate-500">
                  Paket yang berlaku: {access.forSale.map((b) => b.title).join(", ") || "belum ada"}. Atur di menu{" "}
                  <Link href="/admin/bundel" className="text-brand-600 hover:underline">
                    Paket Bundel
                  </Link>
                  . Pembeli selalu mendapat kursi walau kuota penuh.
                </span>
              </span>
            </label>
            {access.bundleOnly && access.forSale.length === 0 && (
              <div className="mt-3">
                <Notice tone="error">Belum ada paket aktif yang terhubung, jadi belum ada yang bisa ikut batch ini.</Notice>
              </div>
            )}

            {pricingBundle && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">Harga Paket ({pricingBundle.title})</h2>
                  <Badge tone={pricingBundle.earlyBirdActive ? "amber" : "green"}>
                    {pricingBundle.earlyBirdActive
                      ? `Early Bird aktif: ${rupiah(pricingBundle.price)}`
                      : `Harga normal aktif: ${rupiah(pricingBundle.price)}`}
                  </Badge>
                </div>
                <p className="mb-4 text-sm text-slate-500">
                  Atur harga Early Bird beserta batas waktunya (WIB). Setelah batas waktu lewat, harga otomatis berubah ke
                  harga normal tanpa perlu mengubah manual. Kosongkan harga Early Bird untuk menonaktifkan.
                </p>
                <input type="hidden" name="bundle_pricing_bundle_id" value={pricingBundle.id} />
                <div className="grid gap-4 sm:grid-cols-4">
                  <Field label="Harga Early Bird (Rp)" htmlFor="bundle_early_bird_price">
                    <input
                      id="bundle_early_bird_price"
                      name="bundle_early_bird_price"
                      type="number"
                      min={1000}
                      step={500}
                      defaultValue={pricingBundle.earlyBirdPrice ?? ""}
                      placeholder="Contoh: 15000"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Early Bird sampai tanggal" htmlFor="bundle_early_bird_date">
                    <input
                      id="bundle_early_bird_date"
                      name="bundle_early_bird_date"
                      type="date"
                      defaultValue={earlyUntil.date}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Jam (WIB)" htmlFor="bundle_early_bird_time">
                    <input
                      id="bundle_early_bird_time"
                      name="bundle_early_bird_time"
                      type="time"
                      defaultValue={earlyUntil.time || "23:59"}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Harga normal setelahnya (Rp)" htmlFor="bundle_regular_price">
                    <input
                      id="bundle_regular_price"
                      name="bundle_regular_price"
                      type="number"
                      min={1000}
                      step={500}
                      required
                      defaultValue={pricingBundle.regularPrice}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            )}

            <h2 className="mt-6 mb-1 font-semibold">Diskon setelah mengerjakan</h2>
            <p className="mb-4 text-sm text-slate-500">
              Peserta yang sudah menyelesaikan Tryout Akbar mendapat potongan ini untuk semua pembelian tryout, terpotong
              otomatis di pembayaran. Isi 0 untuk mematikan diskon.
            </p>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Diskon (%)" htmlFor="discount_percent">
                <input
                  id="discount_percent"
                  name="discount_percent"
                  type="number"
                  min={0}
                  max={90}
                  required
                  defaultValue={ev.discount_percent}
                  className={inputClass}
                />
              </Field>
              <Field label="Berlaku sampai tanggal" htmlFor="discount_date">
                <input id="discount_date" name="discount_date" type="date" defaultValue={until.date} className={inputClass} />
              </Field>
              <Field label="Jam (WIB)" htmlFor="discount_time">
                <input id="discount_time" name="discount_time" type="time" defaultValue={until.time} className={inputClass} />
              </Field>
            </div>

            <div className="mt-6">
              <SubmitButton>Simpan pengaturan</SubmitButton>
            </div>
          </Card>
        </ActionForm>

        <div id="peserta">
          <Card>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">Daftar peserta terdaftar</h2>
              <p className="text-sm text-slate-500">
                {totalParticipants.toLocaleString("id-ID")} peserta{q ? ` cocok dengan "${q}"` : ""}. Kirim link
                simulasi (<code className="rounded bg-slate-100 px-1 py-0.5 text-xs">{simulationUrl}</code>) ke peserta
                melalui WhatsApp, Email, atau salin pesan.
              </p>
            </div>
            <form action="/admin/toakbar#peserta" className="flex gap-2">
              <input type="hidden" name="batch" value={ev.id} />
              <input
                name="q"
                defaultValue={q}
                placeholder="Cari nama atau email…"
                aria-label="Cari peserta Tryout Akbar"
                className={`${inputClass} sm:w-64`}
              />
              <button type="submit" className={buttonClass.secondary}>
                Cari
              </button>
            </form>
          </div>

          {regError && <Notice tone="error">Gagal memuat daftar peserta.</Notice>}
          {!regError && participants.length === 0 && (
            <EmptyState>{q ? "Tidak ada peserta yang cocok." : "Belum ada peserta yang mendaftar."}</EmptyState>
          )}

          {!regError && participants.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 pr-4">Peserta</th>
                    <th className="py-2.5 pr-4">Terdaftar</th>
                    <th className="py-2.5 pr-4">Status pengerjaan</th>
                    <th className="py-2.5">Kirim link simulasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {participants.map((p) => {
                    const st = p.attempt_status ? ATTEMPT_STATUS[p.attempt_status] : null;
                    return (
                      <tr key={p.user_id} className="align-top">
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">{p.full_name || "(tanpa nama)"}</div>
                          <div className="text-xs text-slate-500">{p.email || "-"}</div>
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-600">
                          {formatDate(p.registered_at, true)}
                        </td>
                        <td className="py-3 pr-4">
                          {st ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone={st.tone}>{st.label}</Badge>
                              {p.attempt_id && p.attempt_status !== "in_progress" && (
                                <Link href={`/hasil/${p.attempt_id}`} className="text-xs text-brand-600 hover:underline">
                                  Hasil ↗
                                </Link>
                              )}
                            </div>
                          ) : (
                            <Badge tone="slate">Belum mulai</Badge>
                          )}
                        </td>
                        <td className="py-3">
                          <ParticipantShareActions
                            name={p.full_name}
                            email={p.email}
                            eventTitle={ev.title}
                            scheduleText={scheduleText}
                            simulationUrl={simulationUrl}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pagination page={page} pageCount={pageCount} hrefFor={hrefFor} />
          </Card>
        </div>
      </div>
    </>
  );
}
