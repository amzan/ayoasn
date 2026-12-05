import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Isi artikel (markdown + tabel GFM). HTML mentah tidak dirender, jadi aman dari isian berbahaya. */
export function Markdown({ text }: { text: string }) {
  return (
    <div
      className={[
        "space-y-4 leading-relaxed text-slate-700",
        "[&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-slate-900",
        "[&_h3]:mt-8 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-slate-900",
        "[&_a]:font-medium [&_a]:text-brand-600 [&_a]:underline [&_a]:underline-offset-2",
        "[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-6",
        "[&_blockquote]:border-l-4 [&_blockquote]:border-brand-200 [&_blockquote]:pl-4 [&_blockquote]:text-slate-600",
        "[&_strong]:text-slate-900 [&_img]:rounded-xl [&_hr]:my-8 [&_hr]:border-slate-200",
        "[&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:text-sm",
        "[&_table]:w-full [&_table]:text-sm [&_th]:border-b [&_th]:border-slate-200 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left",
        "[&_td]:border-b [&_td]:border-slate-100 [&_td]:px-3 [&_td]:py-2",
      ].join(" ")}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Judul artikel memakai <h1>; "# Judul" di isi diturunkan jadi <h2>.
          h1: ({ children }) => <h2>{children}</h2>,
          a: ({ href, children }) => {
            const external = href?.startsWith("http") && !href.includes("ayoasn.com");
            return (
              <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                {children}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
