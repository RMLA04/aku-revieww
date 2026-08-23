import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  pgEnum,
  uuid,
  jsonb,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ---------------------------------------------------------------------------
// ENUMS
// ---------------------------------------------------------------------------

export const persistentRoleEnum = pgEnum("persistent_role", [
  "ADMIN", // QTL Director — full system access
  "PROVOST",
  "VP_QTL",
  "ASSOC_VP_QTL",
  "QARC_CHAIR",
  "QAI_NET_DIRECTOR",
  "QAA_REGIONAL", // Farah Naz (PK) / Angelus (EA)
  "QARC_MEMBER",
  "ENTITY_USER", // Dean / Programme Director / SAR Chair — scoped to their program(s)
]);

export const regionEnum = pgEnum("region", ["PK", "EA", "UK"]);

export const reviewModeEnum = pgEnum("review_mode", ["single", "cluster"]);

export const cycleStatusEnum = pgEnum("cycle_status", [
  "active",
  "completed",
  "overdue",
]);

export const stageStatusEnum = pgEnum("stage_status", [
  "pending",
  "in_progress",
  "completed",
  "returned_for_revision",
]);

export const artifactTypeEnum = pgEnum("artifact_type", [
  "SAR",
  "PAR",
  "IMPROVEMENT_PLAN_ENTRY", // RIP (seq 0) / SIP 1-4 (seq 1-4)
  "DEAN_RESPONSE",
  "QARC_COMMENTARY",
  "NOMINATION_GRID",
  "SITE_VISIT_ITINERARY",
  "QARC_MEETING_MINUTES",
  "QARC_MEETING_AGENDA",
  "MEMO", // the initiation memo, Step 1 only
  "OTHER",
]);

export const artifactStatusEnum = pgEnum("artifact_status", [
  "draft",
  "submitted",
  "under_review",
  "returned",
  "accepted",
]);

export const cycleRoleEnum = pgEnum("cycle_role", [
  "DEAN_OR_ENTITY_HEAD",
  "PROGRAMME_DIRECTOR",
  "SAR_CHAIR",
  "SA_GROUP_MEMBER",
  "QARC_MEMBER",
  "EXTERNAL_REVIEWER",
  "REVIEW_TEAM_CHAIR",
  "QAI_TEAM", // Farah Naz / Angelus, acting as internal report reviewers
  "PROVOST",
]);

export const saMemberTypeEnum = pgEnum("sa_member_type", [
  "faculty",
  "staff",
  "student",
]);

export const reviewerAffiliationEnum = pgEnum("reviewer_affiliation", [
  "external",
  "internal_external",
]);

export const reviewerExpertiseEnum = pgEnum("reviewer_expertise", [
  "qa_expert",
  "subject_expert",
  "unspecified",
]);

export const emailSendStatusEnum = pgEnum("email_send_status", [
  "sent",
  "failed",
  "pending",
]);

export const reminderRuleTimingEnum = pgEnum("reminder_rule_timing", [
  "before", // N days before the deadline
  "on", // on the deadline day
  "after", // N days after (overdue)
]);

export const scheduledEmailStatusEnum = pgEnum("scheduled_email_status", [
  "pending",
  "sent",
  "failed",
  "cancelled",
]);

export const timezoneEnum = pgEnum("timezone_choice", ["PK", "EA", "UK"]);

export const milestoneStatusEnum = pgEnum("milestone_status", [
  "not_started",
  "in_progress",
  "completed",
]);
// "overdue" is deliberately not a stored status — same principle as
// workflow stages: it is derived from (deadline < now AND not completed),
// never a value someone sets by hand.

// ---------------------------------------------------------------------------
// USERS
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  persistentRole: persistentRoleEnum("persistent_role").notNull(),
  region: regionEnum("region"), // set for QAA_REGIONAL
  active: boolean("active").notNull().default(true),
  // True for anyone given a shared/temporary password (seeded accounts,
  // admin-created accounts) — forces a change on first login. False for
  // the first-run-setup admin, who already chose their own password.
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  used: boolean("used").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// PROGRAM
// ---------------------------------------------------------------------------

export const programs = pgTable("programs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  entityName: text("entity_name").notNull(), // e.g. "Institute for Educational Development"
  entityShortCode: text("entity_short_code"), // e.g. "IED"
  level: text("level"), // certificate / diploma / undergraduate / advanced diploma / postgraduate
  yearOfCommencement: integer("year_of_commencement"),
  region: regionEnum("region").notNull(),
  disciplineGroupingId: uuid("discipline_grouping_id"), // nullable — deferred
  reviewMode: reviewModeEnum("review_mode").notNull().default("single"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// REVIEW CYCLE
// ---------------------------------------------------------------------------

export const reviewCycles = pgTable("review_cycles", {
  id: uuid("id").primaryKey().defaultRandom(),
  programId: uuid("program_id")
    .notNull()
    .references(() => programs.id, { onDelete: "cascade" }),
  cycleNumber: integer("cycle_number").notNull().default(1),
  startDate: timestamp("start_date"),
  sarDueDate: timestamp("sar_due_date"), // per Policy 030: 4 months from start
  targetCompletionDate: timestamp("target_completion_date"), // policy: 6-8 months to PAR
  // Real institutional schedule data (Annexure 2: QA Review Schedule
  // 2026-2029). Year-only, matching the source document's granularity —
  // deliberately not converted to a fabricated month/day. This is the
  // most authoritative due-year source when present; see seed-data.ts for
  // exactly which programmes have this populated and why.
  scheduledReviewYear: integer("scheduled_review_year"),
  scheduledReviewType: text("scheduled_review_type"), // "SAR" | "PAR" | "UR"
  status: cycleStatusEnum("status").notNull().default("active"),
  currentStageSequence: integer("current_stage_sequence").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// WORKFLOW STAGES (Appendix 3 — 20 steps, instantiated per cycle)
// ---------------------------------------------------------------------------

export const workflowStages = pgTable("workflow_stages", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id")
    .notNull()
    .references(() => reviewCycles.id, { onDelete: "cascade" }),
  sequenceNumber: integer("sequence_number").notNull(), // 1-20
  stageCode: text("stage_code").notNull(), // e.g. "INITIATE", "SAR_TRAINING", "SAR_SUBMIT"...
  title: text("title").notNull(),
  ownerRole: cycleRoleEnum("owner_role"),
  status: stageStatusEnum("status").notNull().default("pending"),
  dueAt: timestamp("due_at"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  // Lets a manager clear a stale/no-longer-relevant overdue flag (e.g. a
  // historical target date that predates real tracking) without falsely
  // marking the step complete. Excluded from overdue once set.
  overdueDismissedAt: timestamp("overdue_dismissed_at"),
});

// ---------------------------------------------------------------------------
// IMPROVEMENT PLAN (RIP + SIP 1-4)
// ---------------------------------------------------------------------------

export const improvementPlanEntries = pgTable("improvement_plan_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id")
    .notNull()
    .references(() => reviewCycles.id, { onDelete: "cascade" }),
  sequenceNumber: integer("sequence_number").notNull(), // 0 = RIP, 1-4 = SIP 1-4
  goodPracticeOrRecommendation: text("good_practice_or_recommendation"),
  intendedOutcomes: text("intended_outcomes"),
  weaknessAreaCell: integer("weakness_area_cell"), // IUCEA cell 1-18
  actionSmart: text("action_smart"),
  targetDate: timestamp("target_date"),
  actionByRole: text("action_by_role"),
  reportedToRole: text("reported_to_role"),
  evaluationEvidence: text("evaluation_evidence"),
  submittedAt: timestamp("submitted_at"),
  presentedToQarcAt: timestamp("presented_to_qarc_at"),
});

// ---------------------------------------------------------------------------
// ARTIFACTS (SAR / PAR / etc.)
// ---------------------------------------------------------------------------

export const artifacts = pgTable("artifacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id")
    .notNull()
    .references(() => reviewCycles.id, { onDelete: "cascade" }),
  workflowStageId: uuid("workflow_stage_id").references(() => workflowStages.id),
  artifactType: artifactTypeEnum("artifact_type").notNull(),
  version: integer("version").notNull().default(1),
  fileUrl: text("file_url"), // external link (Google Drive, per real data pattern)
  // Directly-uploaded file content, stored in Postgres (Neon) rather than
  // on local disk — Render's free-tier filesystem is ephemeral and would
  // lose uploaded files on every redeploy/restart, so the database is the
  // reliable free option here. Base64-encoded, not a native bytea column,
  // to keep this simple with Drizzle's standard column types.
  fileName: text("file_name"),
  fileMimeType: text("file_mime_type"),
  fileSizeBytes: integer("file_size_bytes"),
  fileContentBase64: text("file_content_base64"),
  status: artifactStatusEnum("status").notNull().default("draft"),
  submittedByUserId: uuid("submitted_by_user_id").references(() => users.id),
  submittedAt: timestamp("submitted_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// CYCLE ROLE ASSIGNMENTS (SA group, reviewers, dean, etc. — per cycle)
// ---------------------------------------------------------------------------

export const cycleRoleAssignments = pgTable("cycle_role_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id")
    .notNull()
    .references(() => reviewCycles.id, { onDelete: "cascade" }),
  role: cycleRoleEnum("role").notNull(),
  userId: uuid("user_id").references(() => users.id), // nullable — external people aren't users
  externalName: text("external_name"), // for people without a login (external reviewers, etc.)
  externalEmail: text("external_email"),
  saMemberType: saMemberTypeEnum("sa_member_type"), // only for SA_GROUP_MEMBER
  reviewerAffiliation: reviewerAffiliationEnum("reviewer_affiliation"), // only for EXTERNAL_REVIEWER
  reviewerExpertise: reviewerExpertiseEnum("reviewer_expertise"), // only for EXTERNAL_REVIEWER
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// REVIEWER NOMINATIONS
// ---------------------------------------------------------------------------

export const reviewerNominations = pgTable("reviewer_nominations", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id")
    .notNull()
    .references(() => reviewCycles.id, { onDelete: "cascade" }),
  nomineeName: text("nominee_name").notNull(),
  designation: text("designation"),
  contactEmail: text("contact_email"),
  cvAttached: boolean("cv_attached").notNull().default(false),
  nominationReason: text("nomination_reason"),
  conflictOfInterestNotes: text("conflict_of_interest_notes"),
  status: text("status").notNull().default("proposed"), // proposed | provost_approved | provost_rejected
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// QARC MEETINGS (discretionary, recurring, multi-program)
// ---------------------------------------------------------------------------

export const qarcMeetings = pgTable("qarc_meetings", {
  id: uuid("id").primaryKey().defaultRandom(),
  meetingDate: timestamp("meeting_date").notNull(),
  timezoneNote: text("timezone_note"),
  zoomLink: text("zoom_link"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const qarcMeetingAgendaItems = pgTable("qarc_meeting_agenda_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  qarcMeetingId: uuid("qarc_meeting_id")
    .notNull()
    .references(() => qarcMeetings.id, { onDelete: "cascade" }),
  itemNumber: integer("item_number").notNull(),
  title: text("title").notNull(),
  reviewCycleId: uuid("review_cycle_id").references(() => reviewCycles.id),
  attachmentArtifactId: uuid("attachment_artifact_id").references(() => artifacts.id),
});

// ---------------------------------------------------------------------------
// EMAIL TEMPLATES + EVENTS
// ---------------------------------------------------------------------------

export const emailTemplates = pgTable("email_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  templateCode: text("template_code").notNull().unique(), // T0..T10, LETTER, APPOINTMENT_LETTER
  name: text("name").notNull(),
  triggerStageCode: text("trigger_stage_code"),
  subjectPattern: text("subject_pattern").notNull(),
  bodyPattern: text("body_pattern").notNull(),
  senderRole: text("sender_role"),
  recipientRole: text("recipient_role"),
  ccRoles: jsonb("cc_roles").$type<string[]>().default([]),
  requiredAttachments: jsonb("required_attachments").$type<string[]>().default([]),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const emailEvents = pgTable("email_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id").references(() => reviewCycles.id, {
    onDelete: "cascade",
  }),
  templateId: uuid("template_id").references(() => emailTemplates.id),
  triggeredByStageId: uuid("triggered_by_stage_id").references(() => workflowStages.id),
  triggeredByUserId: uuid("triggered_by_user_id").references(() => users.id),
  recipients: jsonb("recipients").$type<string[]>().notNull(),
  cc: jsonb("cc").$type<string[]>().default([]),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  sendStatus: emailSendStatusEnum("send_status").notNull().default("pending"),
  failureReason: text("failure_reason"),
  sentAt: timestamp("sent_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// MILESTONES
//
// Distinct from workflow stages: a milestone is a larger annual goal owned
// by a specific person, not a step in the official review workflow. Only
// the owner and users with cross-user visibility (ADMIN, QAI_NET_DIRECTOR)
// can see a given milestone — enforced in the query layer, not just the UI.
// ---------------------------------------------------------------------------

export const milestones = pgTable("milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  ownerUserId: uuid("owner_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  programId: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  deadline: timestamp("deadline"), // the ONE fixed deadline for the milestone itself
  status: milestoneStatusEnum("status").notNull().default("not_started"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

// ---------------------------------------------------------------------------
// MILESTONE SUBTASKS
//
// Optional breakdown of a milestone into smaller pieces, each with an
// optional deadline of its own — this is what produces a real timeline
// per milestone (subtasks sorted by date) and a genuine progress
// percentage (completed / total), rather than a single status flag.
// Personal/informal by nature, but visible to admins reviewing the
// milestone, since the requirement is "admin also checks milestones."
// ---------------------------------------------------------------------------

export const milestoneSubtasks = pgTable("milestone_subtasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  milestoneId: uuid("milestone_id")
    .notNull()
    .references(() => milestones.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  deadline: timestamp("deadline"), // optional — subtasks may or may not have one
  completed: boolean("completed").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

// ---------------------------------------------------------------------------
// NOTIFICATIONS (in-app)
//
// Created alongside the automated "your turn" email in advanceStage, but
// only for recipients who are actual system users (external deans/reviewers
// aren't system users and can't see a dashboard, so they get email only).
// ---------------------------------------------------------------------------

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  programId: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// MILESTONE FEEDBACK
//
// Admin/program-director feedback on a milestone. Only the milestone's
// owner and cross-user-visibility roles can read it — enforced in the
// query/action layer, same principle as milestones themselves.
// ---------------------------------------------------------------------------

export const milestoneFeedback = pgTable("milestone_feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  milestoneId: uuid("milestone_id")
    .notNull()
    .references(() => milestones.id, { onDelete: "cascade" }),
  authorUserId: uuid("author_user_id")
    .notNull()
    .references(() => users.id),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// STAGE NOTES
//
// Optional, free-text notes/reflections left by whoever worked a stage,
// visible to other users working later stages of the same cycle. Distinct
// from official documents/artifacts — this is informal handoff context,
// not an institutional record.
// ---------------------------------------------------------------------------

export const stageNotes = pgTable("stage_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  workflowStageId: uuid("workflow_stage_id")
    .notNull()
    .references(() => workflowStages.id, { onDelete: "cascade" }),
  authorUserId: uuid("author_user_id")
    .notNull()
    .references(() => users.id),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at"),
});

// ---------------------------------------------------------------------------
// SCHEDULED EMAILS
//
// Lets a user compose now and have the send happen later. scheduledForUtc
// is the single source of truth for "when" — senderTimezone/
// recipientTimezone are stored only for display (so the UI can show what
// the sender picked and the equivalent recipient-side time), computed at
// schedule time. Processing this table requires a periodic job (same
// pattern as reminder_log) — see scripts/process-scheduled-emails.ts.
// ---------------------------------------------------------------------------

export const scheduledEmails = pgTable("scheduled_emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id")
    .notNull()
    .references(() => reviewCycles.id, { onDelete: "cascade" }),
  workflowStageId: uuid("workflow_stage_id").references(() => workflowStages.id),
  templateId: uuid("template_id").references(() => emailTemplates.id),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  recipientTo: jsonb("recipient_to").$type<string[]>().notNull(),
  recipientCc: jsonb("recipient_cc").$type<string[]>().default([]),
  attachmentArtifactIds: jsonb("attachment_artifact_ids").$type<string[]>().default([]),
  scheduledForUtc: timestamp("scheduled_for_utc").notNull(),
  senderTimezone: timezoneEnum("sender_timezone").notNull(),
  recipientTimezone: timezoneEnum("recipient_timezone"),
  status: scheduledEmailStatusEnum("status").notNull().default("pending"),
  createdByUserId: uuid("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  sentAt: timestamp("sent_at"),
  failureReason: text("failure_reason"),
});

// ---------------------------------------------------------------------------
// QARC ROSTER, ATTENDANCE, REVIEW LOG, MEETINGS, ANNUAL REPORTS
//
// Source: QAI_Master_Dataset.xlsx sheets QARC_members, QARC_Rprt_Rvw,
// QARC_meetings, QARC_annual_reports (uploaded 2026-08-18). Backend
// reference data only, per explicit instruction — no dedicated UI page
// built for this yet.
// ---------------------------------------------------------------------------

export const qarcMembers = pgTable("qarc_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  entity: text("entity"),
  joinDate: timestamp("join_date"),
  retirementDate: timestamp("retirement_date"),
  appointmentLetterUrl: text("appointment_letter_url"),
  status: text("status"), // "Active" | "Retired", as given in the source
});

export const qarcMeetingAttendanceRecords = pgTable("qarc_meeting_attendance", {
  id: uuid("id").primaryKey().defaultRandom(),
  qarcMemberId: uuid("qarc_member_id")
    .notNull()
    .references(() => qarcMembers.id, { onDelete: "cascade" }),
  meetingLabel: text("meeting_label").notNull(), // e.g. "Meeting 01"
  meetingDate: timestamp("meeting_date"),
  present: boolean("present"), // null where the source cell was blank (not yet a member)
});

export const qarcReportReviews = pgTable("qarc_report_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberName: text("member_name").notNull(), // free text — not reliably matchable to a specific programme record
  reportType: text("report_type"), // "SAR" | "RIP" | etc., as given
  entity: text("entity"),
  program: text("program"),
  reviewMonth: timestamp("review_month"),
  comments: text("comments"),
});

export const qarcMeetingsReference = pgTable("qarc_meetings_reference", {
  id: uuid("id").primaryKey().defaultRandom(),
  meetingLabel: text("meeting_label").notNull(),
  meetingDate: timestamp("meeting_date"),
  agenda: text("agenda"),
  minutesUrl: text("minutes_url"),
  actionItems: text("action_items"),
});

export const qarcAnnualReports = pgTable("qarc_annual_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  year: integer("year").notNull(),
  reportUrl: text("report_url"),
});

// ---------------------------------------------------------------------------
// REMINDER RULES + LOG
//
// Deliberately seeded EMPTY by default. Policy 030 and the official
// templates specify fixed day-offsets for only a few stages (see seed-data
// comments) — everywhere else, intervals are relative to variable dates
// (e.g. "1 month before SAR submission," "2-3 weeks before the QARC
// meeting") and should not be guessed as generic 7/3-day reminders. An
// admin must define/confirm each rule before the reminder engine acts on
// it — see lib/db/seed-data.ts for what is and isn't pre-populated, and why.
// ---------------------------------------------------------------------------

export const reminderRules = pgTable("reminder_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  stageCode: text("stage_code").notNull(), // matches WorkflowStage.stageCode
  timing: reminderRuleTimingEnum("timing").notNull(),
  offsetDays: integer("offset_days").notNull().default(0), // magnitude only; sign comes from `timing`
  templateCode: text("template_code").notNull(), // which email template to send
  label: text("label").notNull(), // human-readable, e.g. "7-day SAR reminder"
  active: boolean("active").notNull().default(true),
  sourceNote: text("source_note"), // where this interval comes from (policy clause, template line) — required for traceability
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const reminderLog = pgTable("reminder_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  workflowStageId: uuid("workflow_stage_id")
    .notNull()
    .references(() => workflowStages.id, { onDelete: "cascade" }),
  reminderRuleId: uuid("reminder_rule_id").references(() => reminderRules.id),
  scheduledFor: timestamp("scheduled_for").notNull(),
  sentAt: timestamp("sent_at"),
  recipientEmail: text("recipient_email"),
  status: emailSendStatusEnum("status").notNull().default("pending"),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// AUDIT LOG
// ---------------------------------------------------------------------------

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  reviewCycleId: uuid("review_cycle_id").references(() => reviewCycles.id, {
    onDelete: "set null",
  }),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: uuid("entity_id"),
  metadata: jsonb("metadata"),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// RELATIONS
// ---------------------------------------------------------------------------

export const programsRelations = relations(programs, ({ many }) => ({
  reviewCycles: many(reviewCycles),
}));

export const reviewCyclesRelations = relations(reviewCycles, ({ one, many }) => ({
  program: one(programs, {
    fields: [reviewCycles.programId],
    references: [programs.id],
  }),
  stages: many(workflowStages),
  artifacts: many(artifacts),
  improvementPlanEntries: many(improvementPlanEntries),
  roleAssignments: many(cycleRoleAssignments),
  reviewerNominations: many(reviewerNominations),
  emailEvents: many(emailEvents),
}));

export const workflowStagesRelations = relations(workflowStages, ({ one, many }) => ({
  reviewCycle: one(reviewCycles, {
    fields: [workflowStages.reviewCycleId],
    references: [reviewCycles.id],
  }),
  artifacts: many(artifacts),
}));

export const artifactsRelations = relations(artifacts, ({ one }) => ({
  reviewCycle: one(reviewCycles, {
    fields: [artifacts.reviewCycleId],
    references: [reviewCycles.id],
  }),
  workflowStage: one(workflowStages, {
    fields: [artifacts.workflowStageId],
    references: [workflowStages.id],
  }),
  submittedBy: one(users, {
    fields: [artifacts.submittedByUserId],
    references: [users.id],
  }),
}));

export const cycleRoleAssignmentsRelations = relations(cycleRoleAssignments, ({ one }) => ({
  reviewCycle: one(reviewCycles, {
    fields: [cycleRoleAssignments.reviewCycleId],
    references: [reviewCycles.id],
  }),
  user: one(users, {
    fields: [cycleRoleAssignments.userId],
    references: [users.id],
  }),
}));
