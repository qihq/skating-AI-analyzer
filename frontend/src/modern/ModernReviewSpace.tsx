import { ReactNode } from "react";

import { IslandPageHeader } from "./IslandSurface";

export default function ModernReviewSpace({ children, title = "视频复盘", description }: { children: ReactNode; title?: string; description?: string }) {
  return <div className="modern-space modern-review-space"><IslandPageHeader title={title} description={description}/><div className="modern-legacy-surface">{children}</div></div>;
}
