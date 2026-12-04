import type { Metadata } from "next";
import { getHomeData } from "@/lib/data/queries";
import { getRepository } from "@/lib/data";
import { Topbar, PageContainer } from "@/components/shell/topbar";
import { PrimaryActions, RecentClients, RecentSheets, Shortcuts } from "@/components/home/home-view";
import { DemoNotice } from "@/components/common/demo-notice";

export const metadata: Metadata = { title: "Home" };

/** "Buongiorno" until 17:00 (Italian time), then "Buonasera". */
function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("it-IT", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Rome" }).format(now));
  return hour >= 17 || hour < 4 ? "Buonasera" : "Buongiorno";
}

export default async function HomePage() {
  const repo = getRepository();
  const [data, coach] = await Promise.all([getHomeData(), repo.getCoach()]);
  const firstName = coach.fullName.trim().split(/\s+/)[0] || "Tonia";

  return (
    <>
      <Topbar title="Home" brand />
      <PageContainer className="max-w-[1180px]">
        <DemoNotice mode={repo.mode} />
        <section className="pt-1 pb-5 md:pt-2 md:pb-7">
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] md:text-[36px]">
            {greeting()}, {firstName}!
          </h1>
          <p className="mt-1 text-[16px] text-muted-foreground md:text-[18px]">Cosa vuoi fare oggi?</p>
        </section>

        <PrimaryActions />
        <div className="mt-3 md:mt-4">
          <Shortcuts />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:mt-8 lg:grid-cols-2 lg:gap-5">
          <RecentSheets plans={data.recentPlans} />
          <RecentClients clients={data.recentClients} />
        </div>
      </PageContainer>
    </>
  );
}
