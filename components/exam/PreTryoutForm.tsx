"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { confirmAndStartExam } from "@/app/ujian/actions";

interface PreTryoutFormProps {
  packageId: string;
  back: string;
  ministries: string[];
  initialFullName: string;
  initialFormation: string;
  initialExpectedScore: number | null;
  errorMessage?: string | null;
}

function ReadyButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="w-full rounded-xl bg-brand-600 px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
    >
      {pending ? "Menyiapkan tryout…" : "Siap"}
    </button>
  );
}

export function PreTryoutForm({
  packageId,
  back,
  ministries,
  initialFullName,
  initialFormation,
  initialExpectedScore,
  errorMessage,
}: PreTryoutFormProps) {
  const [fullName, setFullName] = useState(initialFullName);
  const [formation, setFormation] = useState(initialFormation);
  const [query, setQuery] = useState(initialFormation);
  const [open, setOpen] = useState(false);
  const [expectedScore, setExpectedScore] = useState(initialExpectedScore ? String(initialExpectedScore) : "");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q === formation.toLowerCase()) return ministries;
    return ministries.filter((m) => m.toLowerCase().includes(q));
  }, [ministries, query, formation]);

  const parsedScore = Number.parseInt(expectedScore, 10);
  const scoreValid = /^\d+$/.test(expectedScore.trim()) && parsedScore >= 1 && parsedScore <= 550;
  const isValid = fullName.trim().length > 0 && formation.trim().length > 0 && scoreValid;

  const action = confirmAndStartExam.bind(null, packageId, back);

  return (
    <form action={action} className="space-y-5">
      {errorMessage && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </p>
      )}

      <div>
        <label htmlFor="full_name" className="block text-sm font-semibold text-slate-800">
          Nama Lengkap
        </label>
        <p className="mt-0.5 text-xs text-slate-500">Akan ditampilkan di papan peringkat.</p>
        <input
          id="full_name"
          name="full_name"
          type="text"
          required
          maxLength={100}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Masukkan nama lengkap"
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
        />
      </div>

      <div className="relative">
        <label htmlFor="formation_search" className="block text-sm font-semibold text-slate-800">
          Formasi (Kementerian)
        </label>
        <p className="mt-0.5 text-xs text-slate-500">Ketik untuk mencari cepat lalu pilih kementerian tujuanmu.</p>
        <input type="hidden" name="formation" value={formation} />
        <div className="relative mt-1.5">
          <input
            id="formation_search"
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="formation_listbox"
            aria-autocomplete="list"
            autoComplete="off"
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onChange={(e) => {
              const v = e.target.value;
              setQuery(v);
              setOpen(true);
              if (v.trim() !== formation) setFormation("");
            }}
            placeholder="Pilih atau ketik nama kementerian…"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-16 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
          />
          {query && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                setFormation("");
                setOpen(true);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              Ubah
            </button>
          )}
        </div>

        {open && (
          <ul
            id="formation_listbox"
            role="listbox"
            className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
          >
            {filtered.length === 0 ? (
              <li className="px-3.5 py-2.5 text-sm text-slate-500">Kementerian tidak ditemukan.</li>
            ) : (
              filtered.map((item) => {
                const selected = item === formation;
                return (
                  <li key={item} role="option" aria-selected={selected}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setFormation(item);
                        setQuery(item);
                        setOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-sm transition ${
                        selected ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {item}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>

      <div>
        <label htmlFor="expected_score" className="block text-sm font-semibold text-slate-800">
          Ekspektasi Skor
        </label>
        <p className="mt-0.5 text-xs text-slate-500">Target skor SKD yang ingin kamu capai (1–550).</p>
        <input
          id="expected_score"
          name="expected_score"
          type="number"
          inputMode="numeric"
          min={1}
          max={550}
          step={1}
          required
          value={expectedScore}
          onChange={(e) => setExpectedScore(e.target.value)}
          placeholder="Contoh: 420"
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
        />
      </div>

      <div className="space-y-2.5 pt-2">
        <ReadyButton disabled={!isValid} />
        <Link
          href={back}
          className="block text-center text-sm font-medium text-slate-500 hover:text-slate-700 hover:underline"
        >
          ← Kembali
        </Link>
      </div>
    </form>
  );
}
