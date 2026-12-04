import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

// Hanya POST (lewat <form>) agar tidak bisa dipicu oleh tautan/prefetch.
export async function POST() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  // Location relatif: di balik proxy (Helipod) origin server adalah 0.0.0.0:3000, bukan domain publik.
  return new NextResponse(null, { status: 303, headers: { Location: "/" } });
}
