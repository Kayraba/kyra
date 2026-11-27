export const ROLES = ["owner", "manager", "worker", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | "farm.view"
  | "farm.edit" // farm settings
  | "members.manage"
  | "records.edit" // crops, blocks, plantings, stage guides, workbook
  | "tasks.manage" // create/assign/delete tasks
  | "tasks.complete"
  | "harvests.record"
  | "logs.write"
  | "applications.record" // fertiliser applications
  | "assistant.use"
  | "finance.view" // sales, expenses, money reports
  | "finance.edit";

const MATRIX: Record<Role, Permission[]> = {
  owner: ["farm.view", "farm.edit", "members.manage", "records.edit", "tasks.manage", "tasks.complete", "harvests.record", "logs.write", "applications.record", "assistant.use", "finance.view", "finance.edit"],
  manager: ["farm.view", "records.edit", "tasks.manage", "tasks.complete", "harvests.record", "logs.write", "applications.record", "assistant.use", "finance.view", "finance.edit"],
  worker: ["farm.view", "tasks.complete", "harvests.record", "logs.write", "applications.record", "assistant.use"],
  viewer: ["farm.view", "finance.view"],
};

export function can(role: Role | null | undefined, perm: Permission): boolean {
  return !!role && MATRIX[role].includes(perm);
}

export function permissionsFor(role: Role): Permission[] {
  return [...MATRIX[role]];
}

export const ROLE_HELP: Record<Role, string> = {
  owner: "Everything, including team members and farm settings.",
  manager: "Plans crops and batches, edits the workbook and fertiliser products, assigns tasks, records sales and costs.",
  worker: "Sees the plan, completes tasks, records harvests, fertiliser applications and field notes. Does not see money.",
  viewer: "Can look at everything, including sales and costs, but cannot change anything.",
};
