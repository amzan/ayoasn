import { GAME_URL } from "@/lib/env";

// Pintu ke game Meowi Quest. Game mengirim tamu ke /login?next=/game, lalu mereka kembali lewat sini.
export function GET() {
  return new Response(null, { status: 307, headers: { Location: GAME_URL } });
}
