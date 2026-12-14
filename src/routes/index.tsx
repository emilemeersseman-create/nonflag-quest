import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CampaignSetup } from "@/components/CampaignSetup";
import { ChatView } from "@/components/ChatView";
import { CampaignHeader } from "@/components/CampaignHeader";
import { storage } from "@/lib/storage";
import type { Campaign } from "@/lib/types";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Chronicle — Begin Your Quest" },
    { name: "description", content: "Create a personal roleplaying chronicle, attach private campaign pictures, and listen to your story." },
    { property: "og:title", content: "Chronicle — Begin Your Quest" },
    { property: "og:description", content: "Create a personal roleplaying chronicle, attach private campaign pictures, and listen to your story." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Index,
});

function Index() {
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [all, setAll] = useState<Campaign[]>([]);
  const [creatingNew, setCreatingNew] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const list = storage.list();
    setAll(list);
    const activeId = storage.activeId();
    const active = activeId ? list.find((c) => c.id === activeId) : list[0];
    if (active) setCampaign(active);
    setHydrated(true);
  }, []);

  const refresh = () => setAll(storage.list());

  if (!hydrated) return <div className="min-h-screen bg-background" />;

  // Safety net: if we somehow lost the active campaign but chronicles still exist,
  // restore the most recent one instead of dumping the user into setup.
  if (!campaign && !creatingNew && all.length > 0) {
    const restore = storage.get(storage.activeId() ?? "") ?? all[0];
    if (restore) {
      storage.setActive(restore.id);
      setCampaign(restore);
      return <div className="min-h-screen bg-background" />;
    }
  }

  if (creatingNew || !campaign) {
    return (
      <CampaignSetup
        onStart={(c) => {
          setCampaign(c);
          setCreatingNew(false);
          refresh();
        }}
        onCancel={
          all.length > 0
            ? () => {
                setCreatingNew(false);
                if (!campaign) {
                  const c = storage.get(storage.activeId() ?? "") ?? all[0];
                  if (c) setCampaign(c);
                }
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-background">
      <CampaignHeader
        campaign={campaign}
        allCampaigns={all}
        onUpdate={(c) => {
          setCampaign(c);
          refresh();
        }}
        onSwitch={(id) => {
          const c = storage.get(id);
          if (c) setCampaign(c);
        }}
        onNew={() => setCreatingNew(true)}
        onImported={() => {
          const list = storage.list();
          setAll(list);
          const current = list.find((c) => c.id === campaign.id);
          if (current) setCampaign(current);
          else if (list[0]) {
            storage.setActive(list[0].id);
            setCampaign(list[0]);
          }
        }}

        onDelete={(id) => {
          storage.remove(id);
          const rest = storage.list();
          setAll(rest);
          if (id === campaign.id) {
            if (rest.length > 0) {
              storage.setActive(rest[0].id);
              setCampaign(rest[0]);
            } else {
              setCampaign(null);
              setCreatingNew(true);
            }
          }
        }}
      />
      <div className="flex min-h-0 flex-1">
        <ChatView
          key={campaign.id}
          campaign={campaign}
          onUpdate={(c) => {
            setCampaign(c);
            refresh();
          }}
        />
      </div>
    </div>
  );
}
