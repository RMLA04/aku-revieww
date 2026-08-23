"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { milestones, milestoneFeedback, milestoneSubtasks } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { canViewAllMilestones } from "@/lib/db/queries";

async function requireSessionUser() {
  const session = await auth();
  const user = session?.user as { id: string; role: string } | undefined;
  if (!user) throw new Error("Not authenticated.");
  return user;
}

/**
 * Creates a milestone. Defaults the owner to the logged-in user; only
 * ADMIN / QAI_NET_DIRECTOR can assign it to someone else.
 */
export async function createMilestone(formData: FormData) {
  const user = await requireSessionUser();

  const title = formData.get("title") as string;
  const description = (formData.get("description") as string) || null;
  const deadlineRaw = formData.get("deadline") as string;
  const deadline = deadlineRaw ? new Date(deadlineRaw) : null;
  const notes = (formData.get("notes") as string) || null;
  const requestedOwnerId = formData.get("ownerUserId") as string | null;

  const ownerUserId =
    requestedOwnerId && canViewAllMilestones(user.role) ? requestedOwnerId : user.id;

  await db.insert(milestones).values({
    title,
    description,
    ownerUserId,
    deadline,
    notes,
    status: "not_started",
  });

  revalidatePath("/milestones");
  revalidatePath("/admin/users");
  revalidatePath("/dashboard");
}

/**
 * Updates a milestone's status. Only the owner, or a cross-user-visibility
 * role (ADMIN / QAI_NET_DIRECTOR), can do this.
 */
export async function updateMilestoneStatus(
  milestoneId: string,
  status: "not_started" | "in_progress" | "completed"
) {
  const user = await requireSessionUser();

  const [milestone] = await db.select().from(milestones).where(eq(milestones.id, milestoneId)).limit(1);
  if (!milestone) throw new Error("Milestone not found.");

  if (milestone.ownerUserId !== user.id && !canViewAllMilestones(user.role)) {
    throw new Error("You do not have permission to update this milestone.");
  }

  await db
    .update(milestones)
    .set({
      status,
      completedAt: status === "completed" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(milestones.id, milestoneId));

  revalidatePath("/milestones");
  revalidatePath("/admin/users");
  revalidatePath("/dashboard");
}

/**
 * Adds admin/program-director feedback on a milestone. Only visible to the
 * milestone's owner and other cross-user-visibility roles — never to
 * other regular participants, per the requirement that feedback stays
 * between the admin and the individual it's about.
 */
export async function addMilestoneFeedback(milestoneId: string, content: string) {
  const user = await requireSessionUser();

  if (!canViewAllMilestones(user.role)) {
    throw new Error("Only administrators can give milestone feedback.");
  }
  if (!content.trim()) throw new Error("Feedback cannot be empty.");

  await db.insert(milestoneFeedback).values({
    milestoneId,
    authorUserId: user.id,
    content: content.trim(),
  });

  // Revalidate everywhere milestone data is shown: the milestones page
  // itself, the requesting admin's Users page (which shows milestone
  // status per person), and the dashboard (owner's summary card).
  revalidatePath("/milestones");
  revalidatePath("/admin/users");
  revalidatePath("/dashboard");
}

/**
 * Adds an optional subtask to a milestone — a deadline on the subtask
 * itself is optional too. Owner or cross-visibility roles only.
 */
export async function addMilestoneSubtask(milestoneId: string, title: string, deadline?: string) {
  const user = await requireSessionUser();

  const [milestone] = await db.select().from(milestones).where(eq(milestones.id, milestoneId)).limit(1);
  if (!milestone) throw new Error("Milestone not found.");
  if (milestone.ownerUserId !== user.id && !canViewAllMilestones(user.role)) {
    throw new Error("You do not have permission to edit this milestone.");
  }
  if (!title.trim()) throw new Error("Subtask needs a title.");

  await db.insert(milestoneSubtasks).values({
    milestoneId,
    title: title.trim(),
    deadline: deadline ? new Date(deadline) : null,
  });

  revalidatePath("/milestones");
  revalidatePath("/admin/users");
  revalidatePath("/dashboard");
}

export async function toggleMilestoneSubtask(subtaskId: string, milestoneId: string) {
  const user = await requireSessionUser();

  const [milestone] = await db.select().from(milestones).where(eq(milestones.id, milestoneId)).limit(1);
  if (!milestone) throw new Error("Milestone not found.");
  if (milestone.ownerUserId !== user.id && !canViewAllMilestones(user.role)) {
    throw new Error("You do not have permission to edit this milestone.");
  }

  const [subtask] = await db
    .select()
    .from(milestoneSubtasks)
    .where(eq(milestoneSubtasks.id, subtaskId))
    .limit(1);
  if (!subtask) throw new Error("Subtask not found.");

  await db
    .update(milestoneSubtasks)
    .set({ completed: !subtask.completed, completedAt: !subtask.completed ? new Date() : null })
    .where(eq(milestoneSubtasks.id, subtaskId));

  revalidatePath("/milestones");
  revalidatePath("/admin/users");
  revalidatePath("/dashboard");
}
