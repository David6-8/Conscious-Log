import type { Metadata } from "next";
import { KnowledgeChatbot, UserGuideView } from "../conscious-log-app";

export const metadata: Metadata = {
  title: "Conscious Log User Guide",
  description: "The illustrated public guide for capturing, organizing, sharing, and routing Conscious Log entries.",
};

export default function PublicUserGuide() {
  return (
    <main className="public-guide-shell">
      <header className="public-guide-header">
        <a className="public-guide-brand" href="/user-guide" aria-label="Conscious Log User Guide home">
          <span className="brand-mark small" aria-hidden="true"><span /><span /><span /></span>
          <span><strong>Conscious Log</strong><small>Public User Guide</small></span>
        </a>
        <span className="public-guide-access">Guide access only</span>
      </header>
      <div className="public-guide-content"><UserGuideView /></div>
      <KnowledgeChatbot publicOnly />
    </main>
  );
}
