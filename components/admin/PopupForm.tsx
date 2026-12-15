"use client";

import { useState } from "react";
import { savePopup } from "@/app/admin/_actions/popups";
import { toWibInput } from "@/lib/events";
import type { AdminPopup } from "@/lib/popups";
import { ActionForm, SubmitButton } from "./ActionForm";
import { ImageUploadField } from "./ImageUploadField";
import { Card, Field, inputClass } from "./ui";

export function PopupForm({ initial }: { initial?: AdminPopup }) {
  const [image, setImage] = useState(initial?.image_url ?? "");
  const start = toWibInput(initial?.starts_at ?? null);
  const end = toWibInput(initial?.ends_at ?? null);

  return (
    <ActionForm
      action={(fd) => {
        const s = (name: string) => String(fd.get(name) ?? "");
        return savePopup(initial?.id ?? null, {
          title: s("title"),
          image_url: image,
          link_url: s("link_url"),
          cta_label: s("cta_label"),
          start: { date: s("start_date"), time: s("start_time") },
          end: { date: s("end_date"), time: s("end_time") },
          is_active: fd.get("is_active") === "on",
        });
      }}
    >
      <Card className="space-y-5">
        <Field label="Judul" htmlFor="title" hint="Nama di daftar admin, sekaligus keterangan gambar untuk pembaca layar.">
          <input id="title" name="title" required minLength={3} maxLength={150} defaultValue={initial?.title} className={inputClass} />
        </Field>
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Gambar poster</p>
          <ImageUploadField value={image} onChange={setImage} label="Poster" folder="popup" />
          <p className="mt-1 text-xs text-slate-500">Disarankan potret 4:5, mis. 1080×1350 piksel.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tautan (opsional)" htmlFor="link_url" hint="Halaman di situs ini (/toakbar) atau alamat lengkap (https://…).">
            <input id="link_url" name="link_url" placeholder="/toakbar" defaultValue={initial?.link_url ?? ""} className={inputClass} />
          </Field>
          <Field label="Teks tombol (opsional)" htmlFor="cta_label" hint="Tampil bila tautan diisi. Kosong = “Selengkapnya”.">
            <input id="cta_label" name="cta_label" maxLength={40} placeholder="Daftar sekarang" defaultValue={initial?.cta_label ?? ""} className={inputClass} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Mulai tayang" htmlFor="start_date" hint="Kosong = langsung tayang.">
            <input id="start_date" name="start_date" type="date" defaultValue={start.date} className={inputClass} />
          </Field>
          <Field label="Jam mulai (WIB)" htmlFor="start_time">
            <input id="start_time" name="start_time" type="time" defaultValue={start.time} className={inputClass} />
          </Field>
          <Field label="Selesai tayang" htmlFor="end_date" hint="Kosong = tanpa batas.">
            <input id="end_date" name="end_date" type="date" defaultValue={end.date} className={inputClass} />
          </Field>
          <Field label="Jam selesai (WIB)" htmlFor="end_time">
            <input id="end_time" name="end_time" type="time" defaultValue={end.time} className={inputClass} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="is_active" defaultChecked={initial?.is_active ?? true} className="size-4 accent-brand-600" />
          Aktif
        </label>
        <SubmitButton>Simpan</SubmitButton>
      </Card>
    </ActionForm>
  );
}
