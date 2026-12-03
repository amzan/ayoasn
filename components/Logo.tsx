import Image from "next/image";
import Link from "next/link";

export function Logo({ variant = "color", className = "h-8 w-auto" }: { variant?: "color" | "white"; className?: string }) {
  return (
    <Link href="/" aria-label="AyoASN — beranda" className="inline-flex shrink-0 items-center">
      <Image
        src={variant === "white" ? "/brand/logo-white.svg" : "/brand/logo.svg"}
        alt="AyoASN"
        width={860}
        height={280}
        priority
        className={className}
      />
    </Link>
  );
}
