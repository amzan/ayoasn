import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TimeRushRunner } from "@/components/TimeRushRunner";
import { getTimeRushConfig, TIME_RUSH_TESTS } from "@/lib/time-rush";

export function generateStaticParams() {
  return TIME_RUSH_TESTS.map((t) => ({ subtest: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ subtest: string }> }): Promise<Metadata> {
  const { subtest } = await params;
  const cfg = getTimeRushConfig(subtest);
  if (!cfg) return { title: "Latihan Time Rush" };
  return {
    title: `Latihan Time Rush ${cfg.subtest} — Berpacu dengan Waktu`,
    description: cfg.description,
  };
}

export default function TimeRushPage({ params }: { params: Promise<{ subtest: string }> }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-12">
        <Suspense fallback={<div className="mx-auto h-96 max-w-2xl animate-pulse rounded-2xl bg-white" />}>
          <TimeRushContent params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function TimeRushContent({ params }: { params: Promise<{ subtest: string }> }) {
  const { subtest } = await params;
  const cfg = getTimeRushConfig(subtest);
  if (!cfg) notFound();
  return <TimeRushRunner config={cfg} />;
}
