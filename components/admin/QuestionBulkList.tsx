"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteQuestionsBulk, setQuestionsDifficultyBulk } from "@/app/admin/_actions/questions";
import { Badge, buttonClass, Notice, SubtestBadge } from "@/components/admin/ui";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABEL,
  type QuestionDifficulty,
} from "@/lib/admin/question-input";
import type { Subtest } from "@/lib/exam/types";

export interface BulkQuestionItem {
  id: string;
  subtest: Subtest;
  difficulty: QuestionDifficulty;
  excerpt: string;
  topicName: string;
  updatedAtLabel: string;
  packageCount: number | null;
  duplicateCount?: number;
  hasImage: boolean;
  isActive: boolean;
}

const DIFFICULTY_TONE: Record<QuestionDifficulty, "slate" | "amber" | "red"> = {
  sedang: "slate",
  sulit: "amber",
  sangat_sulit: "red",
};

export function QuestionBulkList({ rows }: { rows: BulkQuestionItem[] }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkDifficulty, setBulkDifficulty] = useState<QuestionDifficulty>("sulit");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const visibleIds = rows.map((r) => r.id);
  const selectedInView = visibleIds.filter((id) => selected.has(id));
  const allChecked = rows.length > 0 && selectedInView.length === rows.length;

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDifficulty = () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await setQuestionsDifficultyBulk(ids, bulkDifficulty);
      if (res.ok) {
        setSelected(new Set());
        setFeedback({ ok: true, message: res.message ?? "Tingkat kesulitan diperbarui." });
      } else {
        setFeedback({ ok: false, message: res.error });
      }
    });
  };

  const handleBulkDelete = () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (
      !window.confirm(
        `Hapus ${ids.length} soal terpilih? Soal yang sudah masuk paket tryout atau pernah dikerjakan juga akan dilepas/dihapus. Paket yang berkurang bisa diisi ulang dengan tombol "Isi otomatis".`,
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteQuestionsBulk(ids);
      if (res.ok) {
        setSelected(new Set());
        setFeedback({ ok: true, message: res.message ?? `${ids.length} soal dihapus.` });
      } else {
        setFeedback({ ok: false, message: res.error });
      }
    });
  };

  const handleQuickDelete = (id: string) => {
    if (!window.confirm("Hapus soal ini? Jika ada di dalam paket tryout, soal akan dilepas dari paket.")) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteQuestionsBulk([id]);
      if (res.ok) {
        setSelected((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        setFeedback({ ok: true, message: res.message ?? "1 soal dihapus." });
      } else {
        setFeedback({ ok: false, message: res.error });
      }
    });
  };

  return (
    <div className="space-y-3">
      {feedback && <Notice tone={feedback.ok ? "success" : "error"}>{feedback.message}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={toggleAll}
            className="size-4 accent-brand-600"
          />
          <span>Pilih semua di halaman ini ({rows.length})</span>
        </label>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-brand-700">{selected.size} soal dipilih</span>
            <select
              value={bulkDifficulty}
              onChange={(e) => setBulkDifficulty(e.target.value as QuestionDifficulty)}
              aria-label="Pilih tingkat kesulitan"
              disabled={pending}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              {QUESTION_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {QUESTION_DIFFICULTY_LABEL[d]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkDifficulty}
              disabled={pending}
              className={buttonClass.secondary}
            >
              {pending ? "Menyimpan…" : "Terapkan label"}
            </button>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              disabled={pending}
              className={buttonClass.ghost}
            >
              Batal pilih
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              disabled={pending}
              className={buttonClass.danger}
            >
              {pending ? "Menghapus…" : `Hapus ${selected.size} soal`}
            </button>
          </div>
        )}
      </div>

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {rows.map((r) => {
          const checked = selected.has(r.id);
          return (
            <li key={r.id} className={`flex items-start gap-3 p-4 transition ${checked ? "bg-brand-50/40" : "hover:bg-slate-50"}`}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleOne(r.id)}
                aria-label={`Pilih soal ${r.excerpt}`}
                className="mt-1 size-4 shrink-0 cursor-pointer accent-brand-600"
              />
              <Link href={`/admin/soal/${r.id}`} className="flex min-w-0 flex-1 gap-3">
                <div className="pt-0.5">
                  <SubtestBadge subtest={r.subtest} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm text-slate-800">{r.excerpt}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Badge tone={DIFFICULTY_TONE[r.difficulty]}>
                      {QUESTION_DIFFICULTY_LABEL[r.difficulty]}
                    </Badge>
                    {(r.duplicateCount ?? 1) > 1 && <Badge tone="red">Duplikat {r.duplicateCount}×</Badge>}
                    <span>{r.topicName}</span>
                    <span aria-hidden>·</span>
                    <span>Diubah {r.updatedAtLabel}</span>
                    {r.packageCount !== null && (
                      <>
                        <span aria-hidden>·</span>
                        <span>{r.packageCount} paket</span>
                      </>
                    )}
                    {r.hasImage && <Badge tone="brand">Gambar</Badge>}
                    {!r.isActive && <Badge tone="amber">Nonaktif</Badge>}
                  </div>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => handleQuickDelete(r.id)}
                disabled={pending}
                className="shrink-0 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Hapus
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
