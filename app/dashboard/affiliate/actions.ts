"use server";

import { refresh } from "next/cache";
import { str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { getSessionUser } from "@/lib/auth";
import { dbErrorMessage, messageForCode } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

/** Ajukan pencairan komisi. Batas minimal & saldo diperiksa ulang di database. */
export async function requestPayout(formData: FormData): Promise<ActionResult> {
  if (!(await getSessionUser())) return { ok: false, error: messageForCode("NOT_AUTHENTICATED") };
  const amount = Number(str(formData, "amount").replace(/\D/g, ""));
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: "Isi jumlah pencairan." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_payout", {
    p_amount: amount,
    p_bank_name: str(formData, "bank_name"),
    p_account_number: str(formData, "account_number"),
    p_account_name: str(formData, "account_name"),
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refresh();
  return { ok: true, message: "Pengajuan terkirim. Admin akan mentransfer komisi ke rekeningmu." };
}
