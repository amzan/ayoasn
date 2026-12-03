import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  formatDate,
  inputClass,
  Notice,
  PageHeader,
  Pagination,
} from "@/components/admin/ui";
import { pageParam, param } from "@/lib/admin/queries";
import type { AdminUser } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { grantAccess, revokeAccess, setUserRole } from "../_actions/users";

export const metadata: Metadata = { title: "Pengguna & Akses" };

const PAGE_SIZE = 20;

export default async function UsersPage({ searchParams }: PageProps<"/admin/pengguna">) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const page = pageParam(sp.page);

  const supabase = await createClient();
  const [{ data, error }, { data: pkgData }] = await Promise.all([
    supabase.rpc("admin_list_users", { p_search: q || null, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE }),
    supabase.from("packages").select("id, title").eq("is_premium", true).order("title"),
  ]);
  const { total = 0, users = [] } = (data ?? {}) as { total?: number; users?: AdminUser[] };
  const premiumPackages = (pkgData ?? []) as { id: string; title: string }[];

  return (
    <>
      <PageHeader
        title="Pengguna & Akses"
        description="Aktivasi paket premium dilakukan manual di sini setelah pembayaran dikonfirmasi."
      />

      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Cari nama atau email…" aria-label="Cari pengguna" className={inputClass} />
        <button type="submit" className={buttonClass.secondary}>
          Cari
        </button>
      </form>

      {error && <Notice tone="error">Gagal memuat pengguna.</Notice>}
      {!error && users.length === 0 && <EmptyState>Tidak ada pengguna yang cocok.</EmptyState>}
      <p className="mb-2 text-sm text-slate-500">{total.toLocaleString("id-ID")} pengguna</p>

      <ul className="space-y-3">
        {users.map((u) => {
          const isMe = u.id === me.id;
          const activeAccess = u.access.filter((a) => a.active).length;
          return (
            <li key={u.id}>
              <Card className="p-0!">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
                      {(u.full_name || u.email || "?").charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{u.full_name || "(tanpa nama)"}</span>
                        {u.role === "admin" && <Badge tone="brand">Admin</Badge>}
                        {activeAccess > 0 && <Badge tone="accent">{activeAccess} paket premium</Badge>}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {u.email} · bergabung {formatDate(u.created_at)} · {u.attempts} tryout selesai
                      </span>
                    </span>
                    <span className="text-sm text-brand-600 group-open:hidden">Kelola</span>
                    <span className="hidden text-sm text-slate-500 group-open:inline">Tutup</span>
                  </summary>

                  <div className="grid gap-6 border-t border-slate-100 p-4 md:grid-cols-2">
                    <div>
                      <h3 className="mb-2 text-sm font-semibold">Akses premium</h3>
                      {u.access.length === 0 ? (
                        <p className="text-sm text-slate-500">Belum ada.</p>
                      ) : (
                        <ul className="space-y-2 text-sm">
                          {u.access.map((a) => (
                            <li
                              key={a.package_id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium">{a.title}</span>
                                <span className="text-xs text-slate-500">
                                  {a.expires_at ? `s.d. ${formatDate(a.expires_at)}` : "Tanpa batas waktu"}{" "}
                                  {!a.active && <Badge tone="red">Kedaluwarsa</Badge>}
                                </span>
                              </span>
                              <ActionButton
                                action={revokeAccess.bind(null, u.id, a.package_id)}
                                className="text-red-600!"
                                confirmMessage={`Cabut akses "${a.title}" dari ${u.full_name || u.email}?`}
                              >
                                Cabut
                              </ActionButton>
                            </li>
                          ))}
                        </ul>
                      )}

                      {premiumPackages.length > 0 ? (
                        <ActionForm action={grantAccess} className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3">
                          <input type="hidden" name="user_id" value={u.id} />
                          <select name="package_id" required aria-label="Paket premium" className={inputClass} defaultValue="">
                            <option value="" disabled>
                              Pilih paket premium…
                            </option>
                            {premiumPackages.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                          </select>
                          <label className="block text-xs text-slate-600">
                            Berlaku sampai (kosongkan = tanpa batas)
                            <input type="date" name="expires_on" className={`${inputClass} mt-1`} />
                          </label>
                          <SubmitButton pendingText="Mengaktifkan…">Aktifkan akses</SubmitButton>
                        </ActionForm>
                      ) : (
                        <p className="mt-3 text-xs text-slate-500">Belum ada paket premium.</p>
                      )}
                    </div>

                    <div>
                      <h3 className="mb-2 text-sm font-semibold">Peran</h3>
                      <p className="mb-3 text-sm text-slate-600">
                        {u.role === "admin"
                          ? "Admin dapat mengelola soal, paket, dan pengguna."
                          : "Peserta biasa."}
                      </p>
                      {isMe ? (
                        <p className="text-xs text-slate-500">Ini akun Anda.</p>
                      ) : (
                        <ActionButton
                          action={setUserRole.bind(null, u.id, u.role === "admin" ? "user" : "admin")}
                          variant={u.role === "admin" ? "danger" : "secondary"}
                          confirmMessage={
                            u.role === "admin"
                              ? `Cabut peran admin dari ${u.full_name || u.email}?`
                              : `Jadikan ${u.full_name || u.email} admin? Admin dapat melihat kunci jawaban.`
                          }
                        >
                          {u.role === "admin" ? "Cabut admin" : "Jadikan admin"}
                        </ActionButton>
                      )}
                    </div>
                  </div>
                </details>
              </Card>
            </li>
          );
        })}
      </ul>

      <Pagination
        page={page}
        pageCount={Math.ceil(total / PAGE_SIZE)}
        hrefFor={(p) => `/admin/pengguna?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`}
      />
    </>
  );
}
