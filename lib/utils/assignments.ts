export type CycleRoleAssignmentRow = {
  role: string;
  userId: string | null;
  externalName: string | null;
  externalEmail: string | null;
  createdAt: Date | string;
};

/**
 * The current (most recent) responsible-person assignment for a given
 * cycle role — history is never overwritten, only superseded, so this
 * picks the latest row, not the only row.
 */
export function resolveCurrentAssignment(
  roleAssignments: CycleRoleAssignmentRow[],
  role: string
): CycleRoleAssignmentRow | null {
  const matches = roleAssignments.filter((r) => r.role === role);
  if (matches.length === 0) return null;
  return matches.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )[0];
}
