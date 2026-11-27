// Where a piece of guidance comes from, in the owner's own judgement. Kyra never fills this in.
export const SOURCES = ["research", "manual", "tested_here", "testing"] as const;
export type GuideSource = (typeof SOURCES)[number];
export const SOURCE_LABEL: Record<GuideSource, string> = {
  research: "Research source",
  manual: "Equipment manual",
  tested_here: "Tested on this plantation",
  testing: "Idea still being tested",
};
