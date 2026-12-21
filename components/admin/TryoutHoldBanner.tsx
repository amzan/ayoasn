import { ActionButton } from "@/components/admin/ActionButton";
import { setTryoutHold } from "@/app/admin/_actions/questions";

/** Banner + tombol Hold semua paket tryout sementara saat admin memperbarui soal. */
export function TryoutHoldBanner({ onHold }: { onHold: boolean }) {
  return (
    <div
      className={`mb-4 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
        onHold ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-white text-slate-800"
      }`}
    >
      <div>
        <p className="text-sm font-bold">
          {onHold
            ? "Mode Hold Aktif — Semua paket tryout ditahan sementara"
            : "Tryout Sedang Aktif — Semua paket dapat dikerjakan peserta"}
        </p>
        <p className="mt-0.5 text-xs opacity-80">
          {onHold
            ? "Peserta tidak bisa memulai tryout sementara. Setelah selesai menghapus & mengisi ulang soal, aktifkan kembali."
            : "Aktifkan Hold sebelum menghapus atau mengganti soal dalam jumlah banyak agar peserta tidak terganggu."}
        </p>
      </div>
      <div className="shrink-0">
        {onHold ? (
          <ActionButton
            action={setTryoutHold.bind(null, false)}
            variant="primary"
          >
            Aktifkan Kembali Tryout
          </ActionButton>
        ) : (
          <ActionButton
            action={setTryoutHold.bind(null, true)}
            variant="secondary"
            confirmMessage="Tahan semua paket tryout sementara agar peserta tidak bisa memulai ujian selama proses pembaruan soal?"
          >
            Hold Semua Tryout
          </ActionButton>
        )}
      </div>
    </div>
  );
}
