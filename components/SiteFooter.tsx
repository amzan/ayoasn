import Link from "next/link";
import { Logo } from "@/components/Logo";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-brand-900 text-brand-100">
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 text-sm">
        <Logo variant="white" className="h-7 w-auto" />
        <p className="max-w-2xl leading-relaxed text-brand-200">
          AyoASN adalah platform latihan mandiri, tidak berafiliasi dengan BKN. Pendaftaran CASN resmi hanya melalui{" "}
          <a href="https://sscasn.bkn.go.id" target="_blank" rel="noopener noreferrer" className="font-semibold text-white underline-offset-2 hover:underline">
            sscasn.bkn.go.id
          </a>
          .
        </p>
        <nav aria-label="Tautan footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/kisi-kisi" className="hover:text-white">
            Kisi-kisi SKD
          </Link>
          <Link href="/formasi" className="hover:text-white">
            Formasi & Jadwal CPNS
          </Link>
          <Link href="/artikel" className="hover:text-white">
            Artikel & Tips
          </Link>
          <Link href="/#paket" className="hover:text-white">
            Paket Tryout
          </Link>
        </nav>
        <p className="text-xs text-brand-300">© AyoASN</p>
      </div>
    </footer>
  );
}
