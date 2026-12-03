// Antrean simpan jawaban: kirim berurutan, jawaban terbaru per soal menang,
// yang gagal tetap di antrean sampai flush() berikutnya (tidak ada jawaban hilang).
export interface Answer {
  optionId: string | null;
  doubtful: boolean;
}
/** ok = tersimpan/ditolak permanen, retry = gangguan jaringan, closed = ujian sudah ditutup server. */
export type SendResult = "ok" | "retry" | "closed";
export interface SyncState {
  pending: number;
  failed: boolean;
  closed: boolean;
}

export function createAnswerSync(
  send: (questionId: string, answer: Answer) => Promise<SendResult>,
  onState: (state: SyncState) => void = () => {},
) {
  const dirty = new Map<string, Answer>();
  let running: Promise<void> | null = null;
  let failed = false;
  let closed = false;
  const emit = () => onState({ pending: dirty.size, failed, closed });

  async function run() {
    while (dirty.size > 0 && !closed) {
      const [questionId, answer] = dirty.entries().next().value!;
      let result: SendResult;
      try {
        result = await send(questionId, answer);
      } catch {
        result = "retry";
      }
      if (result === "closed") closed = true;
      else if (result === "retry") {
        failed = true;
        break;
      } else {
        failed = false;
        // Jika soal ini diubah lagi selama pengiriman, versi baru tetap di antrean.
        if (dirty.get(questionId) === answer) dirty.delete(questionId);
      }
      emit();
    }
    emit();
  }

  function flush(): Promise<void> {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    set(questionId: string, answer: Answer) {
      dirty.set(questionId, answer);
      emit();
      return flush();
    },
    flush,
    pending: () => dirty.size,
  };
}
