import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { SectionProgress } from "@/components/admin/SectionProgress";
import { Badge, Card, Field, inputClass, Notice, PageHeader } from "@/components/admin/ui";
import type { SectionStatus } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import { formatEventDate, formatEventTime, getEventStatus, TO_AKBAR_ID, toWibInput } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import { autofillPackage, setPackagePublished } from "../_actions/packages";
import { createToAkbarPackage, saveToAkbarSettings } from "../_actions/events";

export const metadata: Metadata = { title: "Tryout Akbar" };

const PHASE = {
  upcoming: { label: "Belum dibuka", tone: "amber" },
  open: { label: "Sedang berlangsung", tone: "green" },
  ended: { label: "Selesai", tone: "slate" },
} as const;

export default async function ToAkbarAdminPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [ev, { data: event }] = await Promise.all([
    getEventStatus(supabase, TO_AKBAR_ID),
    supabase.from("events").select("package_slug").eq("id", TO_AKBAR_ID).maybeSingle(),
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
  const phase = PHASE[ev.phase];

  return (
    <>
      <PageHeader
        title="Tryout Akbar"
        description="Atur jadwal pelaksanaan, kuota, dan diskon, lalu siapkan paket soalnya dari Bank Soal."
        actions={
          <Link href="/toakbar" target="_blank" className="text-sm font-medium text-brand-600 hover:underline">
            Lihat halaman /toakbar ↗
          </Link>
        }
      />

      <ul className="mb-6 flex flex-wrap gap-2">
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
            <ActionForm action={createToAkbarPackage}>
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

        <ActionForm action={saveToAkbarSettings}>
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
      </div>
    </>
  );
}
