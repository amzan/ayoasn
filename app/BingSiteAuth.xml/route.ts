// File verifikasi Bing Webmaster. Kode user diatur admin di /admin/seo; kosong → 404.
import { connection } from "next/server";
import { getSeoSettings } from "@/lib/seo-settings";

export async function GET() {
  await connection(); // jangan diprerender saat build: nilainya bisa berubah kapan saja
  const { seo_bing_xml_user: user } = await getSeoSettings();
  if (!user) return new Response("Not Found", { status: 404 });
  return new Response(`<?xml version="1.0"?>\n<users>\n\t<user>${user}</user>\n</users>\n`, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
