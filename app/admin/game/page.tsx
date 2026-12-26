import type { Metadata } from "next";
import { Badge, buttonClass, Card, EmptyState, formatDate, Notice, PageHeader } from "@/components/admin/ui";
import { LiveRefresh } from "@/components/LiveRefresh";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Meowi Quest" };

interface GameSession {
  id: string;
  name: string;
  email: string | null;
  playing: boolean;
  end_reason: "hearts" | "completed" | "quit" | "inactive" | null;
  coins: number;
  hearts: number;
  answered: number;
  place_total: number;
  started_at: string;
  last_activity_at: string;
}

const END_LABEL = {
  completed: "Selesai",
  hearts: "Heart habis",
  quit: "Diakhiri pemain",
  inactive: "Ditinggal",
} as const;

export default async function GamePage() {
  await requireAdmin();
  const { data, error } = await (await createClient()).rpc("admin_game_players");
  if (error) console.error("Gagal memuat pemain Meowi Quest:", error.code, error.message);
  const { today_players = 0, today_sessions = 0, sessions = [] } = (data ?? {}) as {
    today_players?: number;
    today_sessions?: number;
    sessions?: GameSession[];
  };
  const playing = sessions.filter((s) => s.playing);
  const history = sessions.filter((s) => !s.playing);

  return (
    <>
      <PageHeader
        title="Meowi Quest"
        description="Sedang bermain = permainannya berjalan dan game terbuka dalam 5 menit terakhir. Data diperbarui otomatis tiap 30 detik."
        actions={
          <form>
            <button type="submit" className={buttonClass.secondary}>
              Muat ulang
            </button>
          </form>
        }
      />

      <LiveRefresh intervalMs={30_000} />
      {error ? (
        <Notice tone="error">
          {error.code === "PGRST202"
            ? "Fungsi pemantauan belum dipasang di database. Jalankan 20261226000055_admin_game_players.sql di SQL Editor Supabase."
            : "Gagal memuat data game. Halaman ini mencoba lagi otomatis."}
        </Notice>
      ) : (
        <>
          <dl className="mb-6 grid gap-3 sm:grid-cols-3">
            {[
              ["Sedang bermain", playing.length],
              ["Pemain hari ini", today_players],
              ["Permainan hari ini", today_sessions],
            ].map(([label, value]) => (
              <Card key={label}>
                <dt className="text-sm text-slate-500">{label}</dt>
                <dd className="mt-1 text-2xl font-bold text-slate-900">{value.toLocaleString("id-ID")}</dd>
              </Card>
            ))}
          </dl>

          <h2 className="mb-3 text-lg font-bold">Sedang bermain</h2>
          {playing.length ? <SessionList sessions={playing} /> : <EmptyState>Belum ada yang bermain saat ini.</EmptyState>}

          <h2 className="mt-8 mb-3 text-lg font-bold">Riwayat terbaru</h2>
          {history.length ? <SessionList sessions={history} /> : <EmptyState>Belum ada riwayat permainan.</EmptyState>}
          <p className="mt-2 text-xs text-slate-500">Menampilkan paling banyak 50 permainan terakhir.</p>
        </>
      )}
    </>
  );
}

function SessionList({ sessions }: { sessions: GameSession[] }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
              {s.name}
              {s.playing ? (
                <Badge tone="green">Bermain</Badge>
              ) : (
                <Badge>{s.end_reason ? END_LABEL[s.end_reason] : "Belum selesai"}</Badge>
              )}
            </p>
            <p className="truncate text-xs text-slate-500">{s.email}</p>
          </div>
          <div className="text-sm text-slate-700 sm:text-right">
            <p>
              {s.coins} koin · {s.hearts} heart · {s.answered}/{s.place_total} tempat
            </p>
            <p className="text-xs text-slate-500">
              Mulai {formatDate(s.started_at, true)} · aktivitas terakhir {formatDate(s.last_activity_at, true)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
