"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const INTERVAL_MS = 4000;

const SLIDES = [
  { src: "/images/hero-asn-duo-1.webp", alt: "Dua ASN berseragam batik Korpri tersenyum" },
  { src: "/images/hero-asn-duo-2.webp", alt: "Dua ASN berseragam batik Korpri tersenyum sambil berpose salam dua jari dan jempol" },
];

/** Foto hero bergantian (crossfade) tiap 4 detik, berulang. Diam di foto pertama bila "kurangi gerakan" aktif. */
export function HeroSlideshow({ sizes }: { sizes: string }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setActive((i) => (i + 1) % SLIDES.length), INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative aspect-square overflow-hidden rounded-3xl shadow-[0_20px_40px_rgba(10,23,54,0.45)] ring-1 ring-white/20">
      {SLIDES.map((s, i) => (
        <Image
          key={s.src}
          src={s.src}
          alt={s.alt}
          fill
          preload={i === 0}
          sizes={sizes}
          aria-hidden={i !== active}
          className={`object-cover transition-opacity duration-1000 ${i === active ? "opacity-100" : "opacity-0"}`}
        />
      ))}
    </div>
  );
}
