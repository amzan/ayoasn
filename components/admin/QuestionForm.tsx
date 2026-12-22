"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveQuestion } from "@/app/admin/_actions/questions";
import {
  OPTION_LABELS,
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABEL,
  type QuestionDifficulty,
  SUBTESTS,
  type OptionLabel,
} from "@/lib/admin/question-input";
import type { Subtest } from "@/lib/exam/types";
import { ImageUploadField } from "./ImageUploadField";
import { buttonClass, Card, Field, inputClass, Notice } from "./ui";

export interface TopicOption {
  id: string;
  subtest: Subtest;
  name: string;
}

export interface QuestionFormValue {
  subtest: Subtest;
  topic_id: string | null;
  difficulty?: QuestionDifficulty;
  body: string;
  image_url: string | null;
  explanation: string | null;
  is_active: boolean;
  options: { label: OptionLabel; body: string; image_url: string | null; is_correct: boolean; weight: number | null }[];
}

interface OptionState {
  label: OptionLabel;
  body: string;
  image_url: string;
  is_correct: boolean;
  weight: string;
  showImage: boolean;
}

const SUBTEST_HELP: Record<Subtest, string> = {
  TWK: "Benar = poin sesuai paket (default 5), salah/kosong = 0. Pilih satu kunci.",
  TIU: "Benar = poin sesuai paket (default 5), salah/kosong = 0. Pilih satu kunci.",
  TKP: "Setiap opsi punya bobot 1–5. Minimal satu opsi bernilai 5.",
};

function blankOptions(): OptionState[] {
  return OPTION_LABELS.map((label) => ({ label, body: "", image_url: "", is_correct: false, weight: "", showImage: false }));
}

export function QuestionForm({
  questionId,
  initial,
  topics,
  defaultSubtest = "TWK",
  defaultTopicId = null,
}: {
  questionId: string | null;
  initial?: QuestionFormValue;
  topics: TopicOption[];
  defaultSubtest?: Subtest;
  defaultTopicId?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [subtest, setSubtest] = useState<Subtest>(initial?.subtest ?? defaultSubtest);
  const [topicId, setTopicId] = useState<string>(initial?.topic_id ?? defaultTopicId ?? "");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>(initial?.difficulty ?? "sedang");
  const [body, setBody] = useState(initial?.body ?? "");
  const [imageUrl, setImageUrl] = useState(initial?.image_url ?? "");
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [options, setOptions] = useState<OptionState[]>(() =>
    initial
      ? initial.options.map((o) => ({
          label: o.label,
          body: o.body,
          image_url: o.image_url ?? "",
          is_correct: o.is_correct,
          weight: o.weight ? String(o.weight) : "",
          showImage: Boolean(o.image_url),
        }))
      : blankOptions(),
  );

  const subtestTopics = topics.filter((t) => t.subtest === subtest);
  const isTkp = subtest === "TKP";

  function updateOption(index: number, patch: Partial<OptionState>) {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  }

  function setCorrect(index: number) {
    setOptions((prev) => prev.map((o, i) => ({ ...o, is_correct: i === index })));
  }

  function changeSubtest(next: Subtest) {
    setSubtest(next);
    if (!topics.some((t) => t.id === topicId && t.subtest === next)) setTopicId("");
  }

  function submit(intent: "stay" | "again") {
    setResult(null);
    const payload = {
      subtest,
      topic_id: topicId || null,
      difficulty,
      body,
      image_url: imageUrl,
      explanation,
      is_active: isActive,
      options: options.map((o) => ({
        label: o.label,
        body: o.body,
        image_url: o.image_url,
        is_correct: isTkp ? false : o.is_correct,
        weight: isTkp && o.weight ? Number(o.weight) : null,
      })),
    };
    startTransition(async () => {
      try {
        const res = await saveQuestion(questionId, payload, intent);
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
      onSubmit={(e) => {
        e.preventDefault();
        submit("stay");
      }}
      className="space-y-6"
    >
      <Card className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">Subtes</legend>
          <div className="flex gap-2">
            {SUBTESTS.map((s) => (
              <label
                key={s}
                className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold ${
                  subtest === s ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                <input
                  type="radio"
                  name="subtest"
                  value={s}
                  checked={subtest === s}
                  onChange={() => changeSubtest(s)}
                  className="sr-only"
                />
                {s}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{SUBTEST_HELP[subtest]}</p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Sub-materi" htmlFor="q-topic">
            <select id="q-topic" value={topicId} onChange={(e) => setTopicId(e.target.value)} className={inputClass}>
              <option value="">— Tanpa sub-materi —</option>
              {subtestTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Tingkat kesulitan" htmlFor="q-difficulty">
            <select
              id="q-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuestionDifficulty)}
              className={inputClass}
            >
              {QUESTION_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {QUESTION_DIFFICULTY_LABEL[d]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          label="Teks soal"
          htmlFor="q-body"
          hint="Baris baru dipertahankan. Rumus boleh ditulis di antara tanda $ … $ (mis. $\frac{3}{4}$)."
        >
          <textarea
            id="q-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={6}
            required
            className={`${inputClass} font-normal leading-relaxed`}
          />
        </Field>

        <Field label="Gambar soal (opsional)">
          <ImageUploadField value={imageUrl} onChange={setImageUrl} label="Gambar soal" />
        </Field>
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Opsi jawaban</h2>
          <div className="flex gap-1">
            <button
              type="button"
              className={buttonClass.ghost}
              disabled={options.length <= 2}
              onClick={() => setOptions((prev) => prev.slice(0, -1))}
            >
              − Kurangi opsi
            </button>
            <button
              type="button"
              className={buttonClass.ghost}
              disabled={options.length >= 5}
              onClick={() =>
                setOptions((prev) => [
                  ...prev,
                  { ...blankOptions()[prev.length], label: OPTION_LABELS[prev.length] },
                ])
              }
            >
              + Tambah opsi
            </button>
          </div>
        </div>

        <ol className="space-y-4">
          {options.map((o, i) => (
            <li
              key={o.label}
              className={`rounded-xl border p-3 ${
                !isTkp && o.is_correct ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-2 grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-bold text-slate-700">
                  {o.label}
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <textarea
                    value={o.body}
                    onChange={(e) => updateOption(i, { body: e.target.value })}
                    rows={2}
                    aria-label={`Teks opsi ${o.label}`}
                    placeholder={`Teks opsi ${o.label}`}
                    className={inputClass}
                  />
                  {o.showImage ? (
                    <ImageUploadField
                      value={o.image_url}
                      onChange={(url) => updateOption(i, { image_url: url })}
                      label={`Gambar opsi ${o.label}`}
                      compact
                    />
                  ) : (
                    <button type="button" className={buttonClass.ghost} onClick={() => updateOption(i, { showImage: true })}>
                      + Gambar untuk opsi {o.label}
                    </button>
                  )}
                </div>
                <div className="mt-1 shrink-0">
                  {isTkp ? (
                    <label className="block text-center text-xs font-medium text-slate-600">
                      Bobot
                      <select
                        value={o.weight}
                        onChange={(e) => updateOption(i, { weight: e.target.value })}
                        className={`${inputClass} mt-1 w-16 px-2`}
                        aria-label={`Bobot opsi ${o.label}`}
                      >
                        <option value="">–</option>
                        {[5, 4, 3, 2, 1].map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center gap-1 text-xs font-medium text-slate-600">
                      <input
                        type="radio"
                        name="correct"
                        checked={o.is_correct}
                        onChange={() => setCorrect(i)}
                        className="size-5 accent-emerald-600"
                      />
                      Kunci
                    </label>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="space-y-4">
        <Field label="Pembahasan" htmlFor="q-explanation" hint="Ditampilkan ke peserta setelah ujian selesai.">
          <textarea
            id="q-explanation"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            rows={5}
            className={inputClass}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="size-4 accent-brand-600"
          />
          Aktif (soal nonaktif tidak ikut disajikan di ujian)
        </label>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {result && (
          <div className="mb-3">
            <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {pending ? "Menyimpan…" : "Simpan soal"}
          </button>
          {!questionId && (
            <button type="button" disabled={pending} onClick={() => submit("again")} className={buttonClass.secondary}>
              Simpan &amp; tambah lagi
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
