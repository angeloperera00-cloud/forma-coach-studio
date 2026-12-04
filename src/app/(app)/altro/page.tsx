import type { Metadata } from "next";
import { getRepository } from "@/lib/data";
import { Topbar, PageContainer } from "@/components/shell/topbar";
import { MoreView } from "@/components/shell/more-view";

export const metadata: Metadata = { title: "Altro" };

export default async function MorePage() {
  const repo = getRepository();
  const unread = await repo.countUnreadActivity();
  return (
    <>
      <Topbar title="Altro" />
      <PageContainer className="max-w-[980px]">
        <MoreView unread={unread} mode={repo.mode} />
      </PageContainer>
    </>
  );
}
