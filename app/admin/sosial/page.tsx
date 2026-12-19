import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, Field, inputClass, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import type { SocialLinks } from "@/lib/social-links";
import { createClient } from "@/lib/supabase/server";
import { saveSocialLinks } from "../_actions/social";

export const metadata: Metadata = { title: "Media Sosial" };

export default async function SocialAdminPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_settings")
    .select("social_whatsapp, social_instagram, social_facebook, social_threads")
    .maybeSingle();
  const s = (data ?? {}) as Partial<SocialLinks>;

  const status = [
    { k: "WhatsApp", on: !!s.social_whatsapp },
    { k: "Instagram", on: !!s.social_instagram },
    { k: "Facebook", on: !!s.social_facebook },
    { k: "Threads", on: !!s.social_threads },
  ];

  return (
    <>
      <PageHeader
        title="Media Sosial"
        description="Atur tautan ikon media sosial yang tampil di footer situs. Kosongkan kolom untuk menyembunyikan ikon."
      />

      <ul className="mb-6 flex flex-wrap gap-2">
        {status.map((x) => (
          <li key={x.k}>
            <Badge tone={x.on ? "green" : "slate"}>
              {x.on ? "✓" : "–"} {x.k}
            </Badge>
          </li>
        ))}
      </ul>

      <ActionForm action={saveSocialLinks} className="space-y-6">
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="WhatsApp" htmlFor="whatsapp" hint="Contoh: https://whatsapp.com/channel/...">
              <input
                id="whatsapp"
                name="whatsapp"
                type="url"
                placeholder="https://whatsapp.com/channel/..."
                defaultValue={s.social_whatsapp ?? ""}
                className={inputClass}
              />
            </Field>
            <Field label="Instagram" htmlFor="instagram" hint="Contoh: https://www.instagram.com/ayoasn.id">
              <input
                id="instagram"
                name="instagram"
                type="url"
                placeholder="https://www.instagram.com/..."
                defaultValue={s.social_instagram ?? ""}
                className={inputClass}
              />
            </Field>
            <Field label="Facebook" htmlFor="facebook" hint="Contoh: https://www.facebook.com/...">
              <input
                id="facebook"
                name="facebook"
                type="url"
                placeholder="https://www.facebook.com/..."
                defaultValue={s.social_facebook ?? ""}
                className={inputClass}
              />
            </Field>
            <Field label="Threads" htmlFor="threads" hint="Contoh: https://www.threads.com/@ayoasn.id">
              <input
                id="threads"
                name="threads"
                type="url"
                placeholder="https://www.threads.com/@..."
                defaultValue={s.social_threads ?? ""}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="mt-5 flex justify-end">
            <SubmitButton>Simpan tautan</SubmitButton>
          </div>
        </Card>
      </ActionForm>
    </>
  );
}
