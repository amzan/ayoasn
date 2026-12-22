"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { savePackage } from "@/app/admin/_actions/packages";
import { DIFFICULTIES, DIFFICULTY_LABEL, sectionMaxScore } from "@/lib/admin/package-input";
import { SUBTESTS } from "@/lib/admin/question-input";
import { slugify } from "@/lib/admin/slug";
import type { Difficulty, Subtest } from "@/lib/exam/types";
import { buttonClass, Card, Field, inputClass, Notice } from "./ui";

export interface PackageFormValue {
  category_id: string;
  title: string;
  slug: string;
  description: string | null;
  difficulty: Difficulty;
  duration_minutes: number;
  is_premium: boolean;
  price: number | null;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  passing_total: number | null;
  is_published: boolean;
  is_practice: boolean;
  sections: { subtest: Subtest; question_count: number; passing_grade: number; correct_points: number }[];
}

export interface PassingPreset {
  id: string;
  name: string;
  twk: number;
  tiu: number;
  tkp: number;
}

interface SectionState {
  enabled: boolean;
  question_count: string;
  passing_grade: string;
  correct_points: string;
}

/** Komposisi SKD standar: TWK 30, TIU 35, TKP 45 soal, 100 menit. */
const SKD_DEFAULT: Record<Subtest, { count: number; grade: number }> = {
  TWK: { count: 30, grade: 65 },
  TIU: { count: 35, grade: 80 },
  TKP: { count: 45, grade: 166 },
};

const toInt = (v: string) => (v.trim() === "" ? NaN : Number(v));

export function PackageForm({
  packageId,
  initial,
  categories,
  presets,
}: {
  packageId: string | null;
  initial?: PackageFormValue;
  categories: { id: string; name: string }[];
  presets: PassingPreset[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? categories[0]?.id ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? "sedang");
  const [duration, setDuration] = useState(String(initial?.duration_minutes ?? 100));
  const [isPremium, setIsPremium] = useState(initial?.is_premium ?? false);
  const [price, setPrice] = useState(initial?.price != null ? String(initial.price) : "");
  const [shuffleQuestions, setShuffleQuestions] = useState(initial?.shuffle_questions ?? true);
  const [shuffleOptions, setShuffleOptions] = useState(initial?.shuffle_options ?? true);
  const [passingTotal, setPassingTotal] = useState(initial?.passing_total != null ? String(initial.passing_total) : "");
  const [isPublished, setIsPublished] = useState(initial?.is_published ?? false);
  const [isPractice, setIsPractice] = useState(initial?.is_practice ?? false);
  const [sections, setSections] = useState<Record<Subtest, SectionState>>(() => {
    const out = {} as Record<Subtest, SectionState>;
    for (const s of SUBTESTS) {
      const found = initial?.sections.find((x) => x.subtest === s);
      out[s] = found
        ? {
            enabled: true,
            question_count: String(found.question_count),
            passing_grade: String(found.passing_grade),
            correct_points: String(found.correct_points),
          }
        : {
            enabled: !initial,
            question_count: String(SKD_DEFAULT[s].count),
            passing_grade: String(SKD_DEFAULT[s].grade),
            correct_points: "5",
          };
    }
    return out;
  });

  function patchSection(s: Subtest, patch: Partial<SectionState>) {
    setSections((prev) => ({ ...prev, [s]: { ...prev[s], ...patch } }));
  }

  /** Paket baru → Latihan Materi: satu subtes 10 soal, tanpa ambang batas. */
  function choosePractice(practice: boolean) {
    setIsPractice(practice);
    if (initial) return;
    setSections(() => {
      const out = {} as Record<Subtest, SectionState>;
      for (const s of SUBTESTS) {
        out[s] = practice
          ? { enabled: s === "TWK", question_count: "10", passing_grade: "0", correct_points: "5" }
          : {
              enabled: true,
              question_count: String(SKD_DEFAULT[s].count),
              passing_grade: String(SKD_DEFAULT[s].grade),
              correct_points: "5",
            };
      }
      return out;
    });
  }

  function applyPreset(p: PassingPreset) {
    setSections((prev) => ({
      TWK: { ...prev.TWK, passing_grade: String(p.twk) },
      TIU: { ...prev.TIU, passing_grade: String(p.tiu) },
      TKP: { ...prev.TKP, passing_grade: String(p.tkp) },
    }));
  }

  const enabled = SUBTESTS.filter((s) => sections[s].enabled);
  const maxOf = (s: Subtest) => {
    const count = toInt(sections[s].question_count);
    const pts = toInt(sections[s].correct_points);
    return Number.isFinite(count) && Number.isFinite(pts) ? sectionMaxScore({ subtest: s, question_count: count, correct_points: pts }) : 0;
  };
  const totalQuestions = enabled.reduce((n, s) => n + (toInt(sections[s].question_count) || 0), 0);
  const totalMax = enabled.reduce((n, s) => n + maxOf(s), 0);

  function submit() {
    setResult(null);
    const payload = {
      category_id: categoryId,
      title,
      slug: slug || slugify(title),
      description,
      difficulty,
      duration_minutes: isPractice ? 600 : toInt(duration),
      is_premium: isPremium,
      price: isPremium && price.trim() ? toInt(price) : null,
      shuffle_questions: shuffleQuestions,
      shuffle_options: shuffleOptions,
      passing_total: passingTotal.trim() ? toInt(passingTotal) : null,
      is_published: isPublished,
      is_practice: isPractice,
      sections: enabled.map((s) => ({
        subtest: s,
        question_count: toInt(sections[s].question_count),
        passing_grade: toInt(sections[s].passing_grade),
        correct_points: s === "TKP" ? 5 : toInt(sections[s].correct_points),
      })),
    };
    startTransition(async () => {
      try {
        const res = await savePackage(packageId, payload);
        if (!res.ok) setResult({ ok: false, text: res.error });
        else if (res.redirectTo) router.push(res.redirectTo);
        else setResult({ ok: true, text: res.message ?? "Tersimpan." });
      } catch {
        setResult({ ok: false, text: "Gagal terhubung ke server. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Card>
        <fieldset>
          <legend className="font-semibold">Jenis paket</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              { practice: false, label: "Tryout", hint: "Simulasi SKD dengan timer & pilihan lock-down; tampil di Katalog Tryout." },
              { practice: true, label: "Latihan Materi", hint: "Tanpa timer & tanpa lock-down; tampil di bagian Latihan Materi dashboard." },
            ].map((o) => (
              <label
                key={o.label}
                className={`flex cursor-pointer gap-3 rounded-xl border-2 p-3 ${
                  isPractice === o.practice ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:border-brand-300"
                }`}
              >
                <input
                  type="radio"
                  name="p-kind"
                  checked={isPractice === o.practice}
                  onChange={() => choosePractice(o.practice)}
                  className="mt-1 size-4 accent-brand-600"
                />
                <span>
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-slate-500">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="Judul paket" htmlFor="p-title" className="sm:col-span-2">
          <input
            id="p-title"
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            className={inputClass}
            placeholder="mis. Tryout SKD CPNS #1"
          />
        </Field>
        <Field label="Slug (alamat halaman)" htmlFor="p-slug" hint={`/paket/${slug || "…"}`}>
          <input
            id="p-slug"
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
            className={inputClass}
          />
        </Field>
        <Field label="Kategori" htmlFor="p-category">
          <select id="p-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Deskripsi" htmlFor="p-desc" className="sm:col-span-2">
          <textarea id="p-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </Field>
        <Field
          label="Tingkat kesulitan"
          htmlFor="p-diff"
          hint="Otomatis disesuaikan oleh sistem berdasarkan proporsi kesulitan soal di dalam paket."
        >
          <select
            id="p-diff"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className={inputClass}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABEL[d]}
              </option>
            ))}
          </select>
        </Field>
        {isPractice ? (
          <div className="text-sm">
            <p className="font-medium text-slate-700">Durasi</p>
            <p className="mt-1 text-slate-500">Tanpa timer (Latihan Materi).</p>
          </div>
        ) : (
          <Field label="Durasi (menit)" htmlFor="p-duration" hint="SKD standar: 100 menit.">
            <input
              id="p-duration"
              type="number"
              min={1}
              max={600}
              required
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className={inputClass}
            />
          </Field>
        )}
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Subtes &amp; ambang batas</h2>
            <p className="text-sm text-slate-500">
              {isPractice
                ? "Latihan Materi: biasanya satu subtes, 10 soal. Ambang batas boleh 0 (hasil latihan tidak menampilkan lulus/tidak)."
                : "Urutan ujian: TWK → TIU → TKP. LULUS jika semua subtes memenuhi ambang batas."}
            </p>
          </div>
          {presets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-500">Preset:</span>
              {presets.map((p) => (
                <button key={p.id} type="button" onClick={() => applyPreset(p)} className={buttonClass.secondary + " px-3! py-1!"}>
                  {p.name} ({p.twk}/{p.tiu}/{p.tkp})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-140 text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="pb-2 font-medium">Subtes</th>
                <th className="pb-2 font-medium">Jumlah soal</th>
                <th className="pb-2 font-medium">Poin benar</th>
                <th className="pb-2 font-medium">Skor maks.</th>
                <th className="pb-2 font-medium">Ambang batas</th>
              </tr>
            </thead>
            <tbody>
              {SUBTESTS.map((s) => {
                const st = sections[s];
                const grade = toInt(st.passing_grade);
                const over = st.enabled && Number.isFinite(grade) && grade > maxOf(s);
                return (
                  <tr key={s} className={`border-t border-slate-100 ${st.enabled ? "" : "opacity-50"}`}>
                    <td className="py-2 pr-3">
                      <label className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={st.enabled}
                          onChange={(e) => patchSection(s, { enabled: e.target.checked })}
                          className="size-4 accent-brand-600"
                        />
                        {s}
                      </label>
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="number"
                        min={1}
                        max={500}
                        disabled={!st.enabled}
                        value={st.question_count}
                        onChange={(e) => patchSection(s, { question_count: e.target.value })}
                        aria-label={`Jumlah soal ${s}`}
                        className={`${inputClass} w-24`}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      {s === "TKP" ? (
                        <span className="text-xs text-slate-500">bobot 1–5</span>
                      ) : (
                        <input
                          type="number"
                          min={1}
                          max={100}
                          disabled={!st.enabled}
                          value={st.correct_points}
                          onChange={(e) => patchSection(s, { correct_points: e.target.value })}
                          aria-label={`Poin benar ${s}`}
                          className={`${inputClass} w-20`}
                        />
                      )}
                    </td>
                    <td className="py-2 pr-3 font-semibold tabular-nums">{st.enabled ? maxOf(s) : "–"}</td>
                    <td className="py-2">
                      <input
                        type="number"
                        min={0}
                        disabled={!st.enabled}
                        value={st.passing_grade}
                        onChange={(e) => patchSection(s, { passing_grade: e.target.value })}
                        aria-label={`Ambang batas ${s}`}
                        aria-invalid={over}
                        className={`${inputClass} w-24 ${over ? "border-red-400!" : ""}`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-semibold">
                <td className="pt-2">Total</td>
                <td className="pt-2 tabular-nums">{totalQuestions} soal</td>
                <td />
                <td className="pt-2 tabular-nums">{totalMax}</td>
                <td className="pt-2">
                  <input
                    type="number"
                    min={0}
                    value={passingTotal}
                    onChange={(e) => setPassingTotal(e.target.value)}
                    placeholder="opsional"
                    aria-label="Ambang batas total (opsional)"
                    className={`${inputClass} w-24`}
                  />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Ambang total kosongkan bila tidak dipakai (SKD hanya memakai ambang per subtes).
        </p>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3">
          <h2 className="font-semibold">Pengacakan</h2>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
              className="size-4 accent-brand-600"
            />
            Acak urutan soal (di dalam tiap subtes)
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={shuffleOptions}
              onChange={(e) => setShuffleOptions(e.target.checked)}
              className="size-4 accent-brand-600"
            />
            Acak urutan opsi jawaban
          </label>
        </div>
        <div className="space-y-3">
          <h2 className="font-semibold">Akses</h2>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isPremium}
              onChange={(e) => setIsPremium(e.target.checked)}
              className="size-4 accent-brand-600"
            />
            Premium (perlu aktivasi admin)
          </label>
          {isPremium && (
            <Field label="Harga (Rp; kosong = hanya aktivasi admin)" htmlFor="p-price">
              <input
                id="p-price"
                type="number"
                min={0}
                step={1000}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className={inputClass}
                placeholder="mis. 25000"
              />
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="size-4 accent-brand-600"
            />
            Terbitkan (tampil &amp; bisa dikerjakan peserta)
          </label>
          {isPublished && (
            <p className="text-xs text-slate-500">Paket hanya bisa diterbitkan bila jumlah soal aktif tiap subtes sudah lengkap.</p>
          )}
        </div>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {result && (
          <div className="mb-3">
            <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>
          </div>
        )}
        <button type="submit" disabled={pending || categories.length === 0} className={buttonClass.primary}>
          {pending ? "Menyimpan…" : packageId ? "Simpan paket" : "Buat paket & pilih soal"}
        </button>
        {categories.length === 0 && <p className="mt-2 text-sm text-red-600">Buat kategori terlebih dahulu.</p>}
      </div>
    </form>
  );
}
