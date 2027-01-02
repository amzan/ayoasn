"use client";

import { useMemo, useState } from "react";
import { SubmitButton } from "./ActionForm";
import { Badge, buttonClass, EmptyState, formatDate, inputClass } from "./ui";

export interface SentRecipientItem {
  user_id: string;
  email: string;
  full_name: string | null;
  sent_count: number;
  last_sent_at: string | null;
}

export interface UnsentRecipientItem {
  user_id: string;
  email: string;
  full_name: string | null;
  sent_count: 0;
  failed_count: number;
  last_error: string | null;
}

export function EmailDeliveryPanels({
  totalSentEmails,
  sentList,
  unsentList,
}: {
  totalSentEmails: number;
  sentList: SentRecipientItem[];
  unsentList: UnsentRecipientItem[];
}) {
  const [sentQuery, setSentQuery] = useState("");
  const [unsentQuery, setUnsentQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filteredSent = useMemo(() => {
    const q = sentQuery.trim().toLowerCase();
    if (!q) return sentList;
    return sentList.filter(
      (x) => x.email.toLowerCase().includes(q) || (x.full_name ?? "").toLowerCase().includes(q),
    );
  }, [sentList, sentQuery]);

  const filteredUnsent = useMemo(() => {
    const q = unsentQuery.trim().toLowerCase();
    if (!q) return unsentList;
    return unsentList.filter(
      (x) => x.email.toLowerCase().includes(q) || (x.full_name ?? "").toLowerCase().includes(q),
    );
  }, [unsentList, unsentQuery]);

  const toggleOne = (email: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const selectFiltered = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const item of filteredUnsent) next.add(item.email);
      return next;
    });
  };

  const clearSelected = () => setSelected(new Set());

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      {/* Daftar email yang gagal / belum (count: 0) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-slate-900">Belum / Gagal Dikirimi Email</h3>
            <p className="text-xs text-slate-500">
              {unsentList.length.toLocaleString("id-ID")} alamat email (terkirim: 0) ·{" "}
              <strong className="text-brand-700">{selected.size.toLocaleString("id-ID")} dicentang</strong>
            </p>
          </div>
          <Badge tone={unsentList.length > 0 ? "amber" : "green"}>Count: 0 ({unsentList.length})</Badge>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={unsentQuery}
            onChange={(e) => setUnsentQuery(e.target.value)}
            placeholder="Cari email atau nama…"
            aria-label="Cari email belum terkirim"
            className={`${inputClass} flex-1 bg-white`}
          />
          <button type="button" onClick={selectFiltered} className={buttonClass.secondary}>
            Pilih semua
          </button>
          {selected.size > 0 && (
            <button type="button" onClick={clearSelected} className={buttonClass.secondary}>
              Reset
            </button>
          )}
        </div>

        {filteredUnsent.length === 0 ? (
          <EmptyState>
            {unsentList.length === 0
              ? "Semua anggota sudah pernah berhasil dikirimi email."
              : "Tidak ada email yang cocok dengan pencarian."}
          </EmptyState>
        ) : (
          <ul className="max-h-80 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-white">
            {filteredUnsent.map((item) => {
              const checked = selected.has(item.email);
              return (
                <li key={item.email}>
                  <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      name="selected_email"
                      value={item.email}
                      checked={checked}
                      onChange={() => toggleOne(item.email)}
                      className="mt-1 size-4 shrink-0 accent-brand-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{item.email}</div>
                      <div className="truncate text-xs text-slate-500">{item.full_name || "(tanpa nama)"}</div>
                      {item.last_error && <div className="mt-0.5 text-xs text-red-600">Gagal: {item.last_error}</div>}
                    </div>
                    <Badge tone={item.failed_count > 0 ? "red" : "slate"}>
                      {item.failed_count > 0 ? `Gagal (${item.failed_count}x)` : "Belum (0)"}
                    </Badge>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">Pastikan subjek, isi pesan &amp; centang konfirmasi sudah diisi di atas.</span>
          <SubmitButton name="intent" value="send_selected" variant="primary" pendingText="Mengirim ke email tercentang…">
            Kirim ke Tercentang ({selected.size})
          </SubmitButton>
        </div>
      </div>

      {/* Daftar email yang sudah berhasil dikirimi */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-slate-900">Sudah Berhasil Dikirimi Email</h3>
            <p className="text-xs text-slate-500">
              {sentList.length.toLocaleString("id-ID")} alamat email · total{" "}
              <strong className="text-emerald-700">{totalSentEmails.toLocaleString("id-ID")}</strong> email terkirim
            </p>
          </div>
          <Badge tone="green">Terkirim: {totalSentEmails.toLocaleString("id-ID")}</Badge>
        </div>

        <div className="mb-3">
          <input
            type="search"
            value={sentQuery}
            onChange={(e) => setSentQuery(e.target.value)}
            placeholder="Cari email atau nama…"
            aria-label="Cari email sudah terkirim"
            className={`${inputClass} bg-white`}
          />
        </div>

        {filteredSent.length === 0 ? (
          <EmptyState>
            {sentList.length === 0 ? "Belum ada email yang tercatat berhasil terkirim." : "Tidak ada email yang cocok."}
          </EmptyState>
        ) : (
          <ul className="max-h-80 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-white">
            {filteredSent.map((item) => (
              <li key={item.email} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-900">{item.email}</div>
                  <div className="truncate text-xs text-slate-500">
                    {item.full_name || "(tanpa nama)"}
                    {item.last_sent_at ? ` · terakhir ${formatDate(item.last_sent_at, true)}` : ""}
                  </div>
                </div>
                <Badge tone="green">{item.sent_count}x terkirim</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
