import { Logo } from "@/components/Logo";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-brand-900 text-brand-100">
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 text-sm">
        <Logo variant="white" className="h-7 w-auto" />
        <p className="max-w-2xl leading-relaxed text-brand-200">
          AyoASN adalah platform latihan mandiri, tidak berafiliasi dengan BKN, dan tidak menjamin kelulusan.
        </p>
        <p className="text-xs text-brand-300">© AyoASN</p>
      </div>
    </footer>
  );
}
