import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasEbookAccess } from "@/lib/ebook";
import { SITE_URL } from "@/lib/env";

const EBOOK_FOLDER_URL = "https://drive.google.com/drive/folders/1CD-Z2lyPaf128gnQY1p9OQMcwtwMORSQ?usp=drive_link";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent("/#ebook-gratis")}`, SITE_URL));
  }

  const allowed = user.role === "admin" || (await hasEbookAccess(user.id));
  if (!allowed) {
    return NextResponse.redirect(new URL("/dashboard?error=EBOOK_LOCKED", SITE_URL));
  }

  return NextResponse.redirect(EBOOK_FOLDER_URL);
}
