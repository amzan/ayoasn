import { createClient } from "@/lib/supabase/server";

export { EBOOK_DOWNLOAD_URL, EBOOK_FILENAME } from "@/lib/ebook-constants";

/** Cek apakah pengguna sudah menyelesaikan minimal 1 transaksi lunas (tryout premium atau bundel). */
export async function hasEbookAccess(userId: string): Promise<boolean> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "paid");
  if (error) {
    console.error("Gagal memeriksa akses ebook:", error.message);
    return false;
  }
  return (count ?? 0) > 0;
}
