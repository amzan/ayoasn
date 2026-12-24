"use client";

import { useState, useTransition } from "react";
import { submitTryoutReview } from "@/app/hasil/actions";

const RATING_LABELS: Record<number, string> = {
  1: "Sangat kurang",
  2: "Kurang",
  3: "Cukup",
  4: "Puas",
  5: "Sangat puas",
};

/**
 * Form rating kepuasan model soal (1–5 bintang) & komentar opsional.
 * Hanya muncul pada percobaan tryout pertama user dan hanya bisa diposting sekali.
 */
export function TryoutReviewCard({ attemptId }: { attemptId: string }) {
  const [rating, setRating] = useState<number>(0);
  const [hovered, setHovered] = useState<number>(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [pending, startTransition] = useTransition();

  if (submitted) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 text-sm text-emerald-950 shadow-xs">
        <p className="font-bold">Terima kasih atas penilaian &amp; komentarmu!</p>
        <p className="mt-1 text-xs text-emerald-800">
          Masukanmu sangat membantu kami meningkatkan kualitas model soal AyoASN.
        </p>
      </section>
    );
  }

  const activeStar = hovered || rating;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1 || rating > 5) {
      setError("Pilih rating kepuasan 1–5 bintang terlebih dahulu.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await submitTryoutReview(attemptId, rating, comment);
      if (!res.ok) {
        setError(res.error);
      } else {
        setSubmitted(true);
      }
    });
  };

  return (
    <section className="rounded-2xl border border-brand-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Bagaimana kepuasanmu terhadap model soal?</h2>
      <p className="mt-1 text-xs text-slate-500">
        Penilaian &amp; komentar (opsional) hanya bisa dikirim satu kali dan dapat tampil di notifikasi beranda.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Rating kepuasan model soal">
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = star <= activeStar;
              return (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={rating === star}
                  aria-label={`${star} bintang (${RATING_LABELS[star]})`}
                  onMouseEnter={() => setHovered(star)}
                  onMouseLeave={() => setHovered(0)}
                  onClick={() => setRating(star)}
                  className={`grid size-10 place-items-center rounded-xl border text-xl transition ${
                    filled
                      ? "border-accent-400 bg-accent-50 text-amber-500"
                      : "border-slate-200 bg-slate-50 text-slate-300 hover:border-slate-300 hover:text-slate-400"
                  }`}
                >
                  ★
                </button>
              );
            })}
            {activeStar > 0 && (
              <span className="ml-2 text-xs font-semibold text-slate-700">{RATING_LABELS[activeStar]}</span>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="tryout-review-comment" className="block text-xs font-semibold text-slate-700">
            Komentar (opsional)
          </label>
          <textarea
            id="tryout-review-comment"
            rows={2}
            maxLength={300}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tulis kesanmu tentang soal tryout ini (maks. 300 karakter)…"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">{comment.length}/300</p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-brand-700 disabled:opacity-60"
          >
            {pending ? "Mengirim…" : "Kirim Penilaian"}
          </button>
        </div>
      </form>
    </section>
  );
}
