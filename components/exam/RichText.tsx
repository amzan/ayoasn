import katex from "katex";
import "katex/dist/katex.min.css";
import { splitMath } from "@/lib/exam/rich-text";

/** Teks soal/opsi/pembahasan: baris baru dipertahankan, $…$ dirender sebagai rumus. */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`whitespace-pre-wrap break-words ${className}`}>
      {splitMath(text).map((s, i) =>
        s.math ? (
          <span
            key={i}
            // Aman: KaTeX meng-escape input dan trust=false menolak \href/\url dkk.
            dangerouslySetInnerHTML={{ __html: katex.renderToString(s.text, { throwOnError: false, trust: false }) }}
          />
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </div>
  );
}
