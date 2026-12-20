import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { EBOOK_FILENAME, hasEbookAccess } from "@/lib/ebook";
import { SITE_URL } from "@/lib/env";

const PDF_PATH = path.join(process.cwd(), "lib", "assets", "catatan-belajar-skd-2027.pdf");

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent("/#ebook-gratis")}`, SITE_URL));
  }

  const allowed = user.role === "admin" || (await hasEbookAccess(user.id));
  if (!allowed) {
    return NextResponse.redirect(new URL("/dashboard?error=EBOOK_LOCKED", SITE_URL));
  }

  const pdf = await readFile(PDF_PATH);
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${EBOOK_FILENAME}"`,
      "Content-Length": String(pdf.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}
