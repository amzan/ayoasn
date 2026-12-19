import Link from "next/link";
import { Logo } from "@/components/Logo";
import { getSocialLinks } from "@/lib/social-links";

function SocialIcons({
  links,
}: {
  links: { key: string; label: string; href: string | null; icon: React.ReactNode }[];
}) {
  const active = links.filter((l): l is typeof l & { href: string } => Boolean(l.href && l.href.startsWith("https://")));
  if (active.length === 0) return null;

  return (
    <div className="flex items-center gap-2.5" aria-label="Media sosial AyoASN">
      {active.map((item) => (
        <a
          key={item.key}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={item.label}
          title={item.label}
          className="inline-flex size-9 items-center justify-center rounded-lg border border-brand-700/80 bg-brand-800/50 text-brand-200 transition hover:border-brand-500 hover:bg-brand-800 hover:text-white"
        >
          {item.icon}
        </a>
      ))}
    </div>
  );
}

export async function SiteFooter() {
  const social = await getSocialLinks();

  const socialItems = [
    {
      key: "whatsapp",
      label: "WhatsApp AyoASN",
      href: social.social_whatsapp,
      icon: (
        <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2m5.79 14.12c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.36-.14-.19-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2.01.9 2.15.07.15.12.32.02.51-.1.19-.14.31-.29.48-.15.17-.31.38-.44.51-.15.14-.3.3-.13.59.17.29.76 1.25 1.63 2.02 1.12.99 2.06 1.3 2.35 1.45.29.14.46.12.63-.07.17-.2.73-.85.92-1.14.19-.29.39-.24.65-.15.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.7-.17 1.38" />
        </svg>
      ),
    },
    {
      key: "instagram",
      label: "Instagram AyoASN",
      href: social.social_instagram,
      icon: (
        <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
          <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4zm9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3" />
        </svg>
      ),
    },
    {
      key: "facebook",
      label: "Facebook AyoASN",
      href: social.social_facebook,
      icon: (
        <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4z" />
        </svg>
      ),
    },
    {
      key: "threads",
      label: "Threads AyoASN",
      href: social.social_threads,
      icon: (
        <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
          <path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.563c-1.108-3.981-3.912-6.008-8.304-6.038-2.93.02-5.158.967-6.625 2.815-1.362 1.716-2.067 4.104-2.093 7.097.026 2.99.73 5.377 2.093 7.094 1.467 1.848 3.696 2.796 6.625 2.816 2.478-.017 4.35-.664 5.724-1.976 1.49-1.425 1.449-3.168.96-4.307-.308-.718-.87-1.298-1.613-1.681-.192 1.454-.664 2.596-1.41 3.413-.95 1.04-2.29 1.622-3.98 1.73-1.278.081-2.487-.23-3.404-.878-1.087-.768-1.733-1.91-1.773-3.134-.074-2.262 1.693-3.902 4.61-4.084 1.042-.065 2.028-.022 2.948.117-.116-.757-.374-1.356-.776-1.787-.548-.589-1.377-.89-2.463-.897h-.038c-.908 0-2.086.26-2.805 1.325l-1.757-1.186c.964-1.427 2.517-2.248 4.562-2.248h.054c3.332.021 5.298 1.99 5.515 5.367.116.05.23.103.342.16 1.272.648 2.186 1.662 2.644 2.931.697 1.93.562 4.585-1.572 6.625-1.772 1.694-4.14 2.539-7.232 2.56m-.295-7.614c-1.555.097-2.556.838-2.52 1.889.035 1.042 1.158 1.652 2.548 1.563 1.242-.079 2.753-.604 3.01-3.281a9.8 9.8 0 0 0-3.038-.171" />
        </svg>
      ),
    },
  ];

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
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-brand-800/80 pt-4">
          <p className="text-xs text-brand-300">© AyoASN</p>
          <SocialIcons links={socialItems} />
        </div>
      </div>
    </footer>
  );
}
