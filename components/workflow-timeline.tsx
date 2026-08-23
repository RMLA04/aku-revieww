"use client";

import { useState, useTransition, useRef } from "react";
import {
  advanceStage,
  setStageDueDate,
  setResponsiblePerson,
  uploadStageDocument,
  composeStageEmail,
  sendComposedEmail,
  scheduleComposedEmail,
  deleteStageDocument,
  addStageNote,
  editStageNote,
  deleteStageNote,
} from "@/lib/actions/workflow";
import { WORKFLOW_STAGE_TEMPLATE, DIRECTOR_DIRECTORY, EMAIL_TEMPLATES } from "@/lib/db/seed-data";
import { formatDate } from "@/lib/utils/format";
import { resolveCurrentAssignment, type CycleRoleAssignmentRow } from "@/lib/utils/assignments";
import { computeTimezoneEquivalents, TIMEZONE_LABELS } from "@/lib/utils/timezone";

type Stage = {
  id: string;
  sequenceNumber: number;
  stageCode: string;
  title: string;
  status: "pending" | "in_progress" | "completed" | "returned_for_revision";
  ownerRole: string | null;
  dueAt: Date | string | null;
};

type DocumentRow = { id: string; workflowStageId: string | null; fileName: string | null; createdAt: Date | string };
type NoteRow = { id: string; workflowStageId: string; content: string; authorName: string; authorUserId: string; createdAt: Date | string; updatedAt: Date | string | null };

const STAGE_META = new Map(WORKFLOW_STAGE_TEMPLATE.map((s) => [s.stageCode, s]));

const OWNER_LABELS: Record<string, string> = {
  DEAN_OR_ENTITY_HEAD: "Dean / Entity Head",
  PROGRAMME_DIRECTOR: "Programme Director",
  SAR_CHAIR: "SAR Chair",
  SA_GROUP_MEMBER: "Self-Assessment Group",
  QARC_MEMBER: "QARC",
  EXTERNAL_REVIEWER: "External Peer Reviewer",
  REVIEW_TEAM_CHAIR: "Review Team Chair",
  QAI_TEAM: "QAI Team (Farah Naz / Angelus)",
  PROVOST: "Provost",
};

export function WorkflowTimeline({
  stages,
  allStages,
  reviewCycleId,
  programId,
  canManage,
  roleAssignments,
  internalUsers,
  documents,
  notes,
  currentUserId,
}: {
  stages: Stage[];
  allStages?: Stage[]; // full 21-step list, for resolving "next" stage even when `stages` is a filtered subset (e.g. the "Right now" panel)
  reviewCycleId: string;
  programId: string;
  canManage: boolean;
  roleAssignments: CycleRoleAssignmentRow[];
  internalUsers: { id: string; name: string; email: string }[];
  documents: DocumentRow[];
  notes: NoteRow[];
  currentUserId: string;
}) {
  const lookupStages = allStages ?? stages;
  return (
    <ol className="relative border-l-2 border-line ml-3">
      {stages.map((stage) => (
        <TimelineItem
          key={stage.id}
          stage={stage}
          nextStage={lookupStages.find((s) => s.sequenceNumber === stage.sequenceNumber + 1) ?? null}
          reviewCycleId={reviewCycleId}
          programId={programId}
          canManage={canManage}
          roleAssignments={roleAssignments}
          internalUsers={internalUsers}
          documents={documents.filter((d) => d.workflowStageId === stage.id)}
          notes={notes.filter((n) => n.workflowStageId === stage.id)}
          currentUserId={currentUserId}
        />
      ))}
    </ol>
  );
}

function TimelineItem({
  stage,
  nextStage,
  reviewCycleId,
  programId,
  canManage,
  roleAssignments,
  internalUsers,
  documents,
  notes,
  currentUserId,
}: {
  stage: Stage;
  nextStage: Stage | null;
  reviewCycleId: string;
  programId: string;
  canManage: boolean;
  roleAssignments: CycleRoleAssignmentRow[];
  internalUsers: { id: string; name: string; email: string }[];
  documents: DocumentRow[];
  notes: NoteRow[];
  currentUserId: string;
}) {
  const [isPending, startTransition] = useTransition();

  const [emailMode, setEmailMode] = useState<"closed" | "recipient" | "compose">("closed");
  const [recipient, setRecipient] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [composedSubject, setComposedSubject] = useState("");
  const [composedBody, setComposedBody] = useState("");
  const [availableAttachments, setAvailableAttachments] = useState<{ id: string; fileName: string }[]>([]);
  const [checkedAttachments, setCheckedAttachments] = useState<Set<string>>(new Set());
  const [sendResult, setSendResult] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");
  const [senderTz, setSenderTz] = useState<"PK" | "EA" | "UK">("PK");
  const [recipientTz, setRecipientTz] = useState<"PK" | "EA" | "UK">("PK");

  const [showDueForm, setShowDueForm] = useState(false);
  const [showResponsibleForm, setShowResponsibleForm] = useState(false);
  const [responsibleChoice, setResponsibleChoice] = useState("");
  const [externalName, setExternalName] = useState("");
  const [externalEmail, setExternalEmail] = useState("");
  const [dueInput, setDueInput] = useState(
    stage.dueAt ? new Date(stage.dueAt).toISOString().slice(0, 10) : ""
  );
  const [showNotes, setShowNotes] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showAssignNext, setShowAssignNext] = useState(false);
  const [nextAssignChoice, setNextAssignChoice] = useState("");
  const [nextAssignExternalName, setNextAssignExternalName] = useState("");
  const [nextAssignExternalEmail, setNextAssignExternalEmail] = useState("");
  const meta = STAGE_META.get(stage.stageCode);
  const [selectedTemplateCode, setSelectedTemplateCode] = useState(meta?.emailTemplateCodes[0] ?? "");

  const isCompleted = stage.status === "completed";
  const isCurrent = stage.status === "in_progress";
  const dueDate = stage.dueAt ? new Date(stage.dueAt) : null;
  const isOverdue = !isCompleted && !!dueDate && dueDate.getTime() < Date.now();
  const daysUntilDue = dueDate
    ? Math.ceil((dueDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  const currentAssignment = stage.ownerRole
    ? resolveCurrentAssignment(roleAssignments, stage.ownerRole)
    : null;
  const assignedUser = currentAssignment?.userId
    ? internalUsers.find((u) => u.id === currentAssignment.userId)
    : null;
  const responsibleName = assignedUser?.name ?? currentAssignment?.externalName ?? null;
  const responsibleEmail = assignedUser?.email ?? currentAssignment?.externalEmail ?? null;

  const dotClass = isOverdue
    ? "bg-danger border-danger"
    : isCompleted
    ? "bg-success border-success"
    : isCurrent
    ? "bg-gold-500 border-gold-600"
    : "bg-white border-line";

  async function handleAdvance() {
    startTransition(async () => {
      await advanceStage(reviewCycleId, stage.id, programId);
    });
  }

  async function handleAdvanceWithAssignment() {
    const confirmed = window.confirm(
      `Are you sure "${stage.title}" is complete and everything is correct?\n\nThis cannot be undone.`
    );
    if (!confirmed) return;

    startTransition(async () => {
      if (nextAssignChoice) {
        await advanceStage(reviewCycleId, stage.id, programId, { userId: nextAssignChoice });
      } else if (nextAssignExternalName) {
        await advanceStage(reviewCycleId, stage.id, programId, {
          externalName: nextAssignExternalName,
          externalEmail: nextAssignExternalEmail,
        });
      } else {
        await advanceStage(reviewCycleId, stage.id, programId);
      }
      setShowAssignNext(false);
    });
  }

  async function handleSetDueDate() {
    if (!dueInput) return;
    startTransition(async () => {
      await setStageDueDate(stage.id, programId, dueInput);
      setShowDueForm(false);
    });
  }

  async function handleSetResponsible() {
    if (!stage.ownerRole) return;
    startTransition(async () => {
      if (responsibleChoice) {
        await setResponsiblePerson(reviewCycleId, programId, stage.ownerRole!, { userId: responsibleChoice });
      } else if (externalName) {
        await setResponsiblePerson(reviewCycleId, programId, stage.ownerRole!, { externalName, externalEmail });
      } else {
        return;
      }
      setShowResponsibleForm(false);
      setResponsibleChoice("");
      setExternalName("");
      setExternalEmail("");
    });
  }

  async function handleCompose() {
    if (!recipient || !selectedTemplateCode) return;
    startTransition(async () => {
      const result = await composeStageEmail(programId, stage.id, selectedTemplateCode, recipient);
      setComposedSubject(result.subject);
      setComposedBody(result.body);
      setAvailableAttachments(result.availableAttachments);
      setCheckedAttachments(new Set());
      setEmailMode("compose");
    });
  }

  async function handleSendNow() {
    startTransition(async () => {
      const result = await sendComposedEmail(reviewCycleId, stage.id, programId, {
        to: recipient,
        cc: ccInput,
        subject: composedSubject,
        body: composedBody,
        attachmentIds: Array.from(checkedAttachments),
        templateCode: selectedTemplateCode || undefined,
      });
      setSendResult(result.status === "sent" ? "Sent." : `Not sent: ${result.failureReason}`);
      setEmailMode("closed");
    });
  }

  async function handleSchedule() {
    if (!scheduleDate || !scheduleTime) return;
    startTransition(async () => {
      await scheduleComposedEmail(reviewCycleId, stage.id, programId, {
        to: recipient,
        cc: ccInput,
        subject: composedSubject,
        body: composedBody,
        attachmentIds: Array.from(checkedAttachments),
        templateCode: selectedTemplateCode || undefined,
        dateLocal: scheduleDate,
        timeLocal: scheduleTime,
        senderTimezone: senderTz,
        recipientTimezone: recipientTz,
      });
      setSendResult(`Scheduled for ${scheduleDate} ${scheduleTime} (${TIMEZONE_LABELS[senderTz]}).`);
      setEmailMode("closed");
      setShowSchedule(false);
    });
  }

  async function handleDeleteDocument(docId: string) {
    startTransition(async () => {
      await deleteStageDocument(docId, programId);
    });
  }

  async function handleAddNote() {
    if (!newNote.trim()) return;
    startTransition(async () => {
      await addStageNote(stage.id, programId, newNote);
      setNewNote("");
    });
  }

  async function handleSaveEditedNote() {
    if (!editingNoteId || !editingNoteText.trim()) return;
    startTransition(async () => {
      await editStageNote(editingNoteId, programId, editingNoteText);
      setEditingNoteId(null);
      setEditingNoteText("");
    });
  }

  async function handleDeleteNote(noteId: string) {
    if (!window.confirm("Delete this note?")) return;
    startTransition(async () => {
      await deleteStageNote(noteId, programId);
    });
  }

  function toggleAttachment(id: string) {
    setCheckedAttachments((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const tzPreview =
    scheduleDate && scheduleTime ? computeTimezoneEquivalents(scheduleDate, scheduleTime, senderTz) : null;

  return (
    <li className="mb-6 ml-6">
      <span className={`absolute -left-[9px] mt-1 h-4 w-4 rounded-full border-2 ${dotClass}`} aria-hidden />
      <div
        className={`rounded-sm border px-4 py-3 ${
          isOverdue
            ? "border-danger bg-maroon-100/60"
            : isCurrent
            ? "border-gold-500 bg-gold-100/40"
            : isCompleted
            ? "border-line bg-white"
            : "border-line bg-paper-dim/50"
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-ink-soft">
              Step {stage.sequenceNumber} of 21
              {stage.ownerRole && ` · ${OWNER_LABELS[stage.ownerRole] ?? stage.ownerRole}`}
            </p>
            <p className={`font-medium ${isCurrent ? "text-navy-900" : "text-ink"}`}>{stage.title}</p>
            {stage.ownerRole && (
              <p className="text-xs text-ink-soft mt-1">
                Responsible: {responsibleName ?? "Unassigned"}
                {responsibleEmail ? ` (${responsibleEmail})` : ""}
              </p>
            )}
            {dueDate && (
              <p className={`text-xs mt-0.5 ${isOverdue ? "text-danger font-medium" : "text-ink-soft"}`}>
                {isOverdue
                  ? `Overdue by ${Math.abs(daysUntilDue!)} day${Math.abs(daysUntilDue!) === 1 ? "" : "s"} (due ${formatDate(dueDate)})`
                  : `Due ${formatDate(dueDate)}${isCompleted ? "" : ` · ${daysUntilDue} day${daysUntilDue === 1 ? "" : "s"} remaining`}`}
              </p>
            )}
          </div>
          <span
            className={`text-xs px-2 py-1 rounded-full shrink-0 ${
              isOverdue
                ? "bg-danger/10 text-danger"
                : isCompleted
                ? "bg-success/10 text-success"
                : isCurrent
                ? "bg-gold-500/20 text-gold-600"
                : "bg-line/50 text-ink-soft"
            }`}
          >
            {isOverdue ? "Overdue" : isCompleted ? "Completed" : isCurrent ? "Current" : "Upcoming"}
          </span>
        </div>

        {canManage && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* Only "Mark complete" genuinely needs to disappear once a
                step is done — you can't complete it twice. Everything
                else below (assign/reassign, resend a communication,
                change a deadline) stays available regardless of
                completion status: real historical data often needs a
                responsible person corrected after the fact, or a past
                step's official email re-sent — including Step 1's memo,
                which was wrongly disappearing for any programme that had
                already moved past it. */}
            {!isCompleted && isCurrent && !showAssignNext && (
              <button
                onClick={() => setShowAssignNext(true)}
                disabled={isPending}
                className="text-xs bg-maroon-700 hover:bg-maroon-800 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
              >
                Mark complete & advance
              </button>
            )}
            {meta && meta.emailTemplateCodes.length > 0 && emailMode === "closed" && (
              <button
                onClick={() => {
                  if (meta.emailTemplateCodes.length === 1) setSelectedTemplateCode(meta.emailTemplateCodes[0]);
                  setEmailMode("recipient");
                }}
                className="text-xs border border-navy-700 text-navy-800 px-3 py-1.5 rounded-sm hover:bg-navy-100"
              >
                {stage.stageCode === "INITIATE" ? "Memo" : `Compose ${meta.emailTemplateCodes[0]} email`}
              </button>
            )}
            {!showDueForm && (
              <button
                onClick={() => setShowDueForm(true)}
                className="text-xs border border-line text-ink-soft px-3 py-1.5 rounded-sm hover:bg-paper-dim"
              >
                {dueDate ? "Change deadline" : "Set deadline"}
              </button>
            )}
            {stage.ownerRole && !showResponsibleForm && (
              <button
                onClick={() => setShowResponsibleForm(true)}
                className="text-xs border border-line text-ink-soft px-3 py-1.5 rounded-sm hover:bg-paper-dim"
              >
                {responsibleName ? "Change responsible person" : "Assign responsible person"}
              </button>
            )}
          </div>
        )}

        {showAssignNext && (
          <div className="mt-3 border-t border-line pt-3 space-y-2">
            {nextStage ? (
              <>
                <p className="text-xs text-ink-soft">
                  Who should handle the next step —{" "}
                  <span className="font-medium text-ink">{nextStage.title}</span>
                  {nextStage.ownerRole && ` (${OWNER_LABELS[nextStage.ownerRole] ?? nextStage.ownerRole})`}?
                </p>
                <select
                  value={nextAssignChoice}
                  onChange={(e) => {
                    setNextAssignChoice(e.target.value);
                    if (e.target.value) {
                      setNextAssignExternalName("");
                      setNextAssignExternalEmail("");
                    }
                  }}
                  className="text-xs border border-line rounded-sm px-2 py-1.5 w-full"
                >
                  <option value="">— Select an internal user —</option>
                  {internalUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    placeholder="Or: external name"
                    value={nextAssignExternalName}
                    onChange={(e) => {
                      setNextAssignExternalName(e.target.value);
                      if (e.target.value) setNextAssignChoice("");
                    }}
                    className="text-xs border border-line rounded-sm px-2 py-1.5 flex-1 min-w-[140px]"
                  />
                  <input
                    type="email"
                    placeholder="External email"
                    value={nextAssignExternalEmail}
                    onChange={(e) => setNextAssignExternalEmail(e.target.value)}
                    className="text-xs border border-line rounded-sm px-2 py-1.5 flex-1 min-w-[140px]"
                  />
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-soft">This is the final step — no next assignment needed.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleAdvanceWithAssignment}
                disabled={isPending}
                className="text-xs bg-maroon-700 hover:bg-maroon-800 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
              >
                {nextAssignChoice || nextAssignExternalName ? "Complete & assign" : "Complete & advance"}
              </button>
              <button
                onClick={() => setShowAssignNext(false)}
                disabled={isPending}
                className="text-xs text-ink-soft hover:underline"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {emailMode === "recipient" && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {meta && meta.emailTemplateCodes.length > 1 && (
              <select
                value={selectedTemplateCode}
                onChange={(e) => setSelectedTemplateCode(e.target.value)}
                className="w-full text-xs border border-line rounded-sm px-2 py-1.5 bg-white mb-1"
              >
                {meta.emailTemplateCodes.map((code) => {
                  const t = EMAIL_TEMPLATES.find((t) => t.templateCode === code);
                  return (
                    <option key={code} value={code}>
                      {code} — {t?.name ?? code}
                    </option>
                  );
                })}
              </select>
            )}
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) setRecipient(e.target.value);
              }}
              className="text-xs border border-line rounded-sm px-2 py-1.5 bg-white"
            >
              <option value="">— Choose from known directors/deans —</option>
              {DIRECTOR_DIRECTORY.map((d) => (
                <option key={d.email} value={d.email}>
                  {d.title} {d.firstName} {d.lastName} ({d.position})
                </option>
              ))}
            </select>
            <input
              type="email"
              placeholder="or type any recipient@aku.edu"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="text-xs border border-line rounded-sm px-2 py-1.5 flex-1 min-w-[200px]"
            />
            <button
              onClick={handleCompose}
              disabled={isPending || !recipient}
              className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
            >
              Compose
            </button>
            <button onClick={() => setEmailMode("closed")} className="text-xs text-ink-soft hover:underline">
              Cancel
            </button>
          </div>
        )}

        {emailMode === "compose" && (
          <div className="mt-3 border-t border-line pt-3 space-y-2">
            <div className="flex items-center gap-2">
              <label className="text-xs text-ink-soft shrink-0">To:</label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="recipient@aku.edu — add more, comma-separated"
                className="flex-1 text-xs border border-line rounded-sm px-2 py-1.5 font-medium text-ink"
              />
            </div>
            <p className="text-xs text-ink-soft italic">
              Greeting personalized automatically from the first address above — review and edit the body before sending.
            </p>
            <div className="flex items-center gap-2">
              <label className="text-xs text-ink-soft shrink-0">Cc:</label>
              <input
                type="text"
                placeholder="optional, comma-separated (e.g. faisal.notta@aku.edu, farahnaz.rizwan@aku.edu)"
                value={ccInput}
                onChange={(e) => setCcInput(e.target.value)}
                className="flex-1 text-xs border border-line rounded-sm px-2 py-1.5"
              />
            </div>
            <input
              type="text"
              value={composedSubject}
              onChange={(e) => setComposedSubject(e.target.value)}
              className="w-full text-xs border border-line rounded-sm px-2 py-1.5"
            />
            <textarea
              value={composedBody}
              onChange={(e) => setComposedBody(e.target.value)}
              rows={8}
              className="w-full text-xs border border-line rounded-sm px-2 py-1.5 font-mono"
            />

            {availableAttachments.length > 0 ? (
              <div>
                <p className="text-xs text-ink-soft mb-1">
                  Attach documents (optional — only checked files are sent):
                </p>
                {availableAttachments.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-xs py-0.5">
                    <input
                      type="checkbox"
                      checked={checkedAttachments.has(a.id)}
                      onChange={() => toggleAttachment(a.id)}
                    />
                    {a.fileName}
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-soft italic">
                No documents uploaded yet for this step — nothing to attach. Upload one below, then compose again to attach it.
              </p>
            )}

            {!showSchedule ? (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={handleSendNow}
                  disabled={isPending}
                  className="text-xs bg-maroon-700 hover:bg-maroon-800 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
                >
                  Send now
                </button>
                <button
                  onClick={() => setShowSchedule(true)}
                  className="text-xs border border-navy-700 text-navy-800 px-3 py-1.5 rounded-sm hover:bg-navy-100"
                >
                  Schedule for later
                </button>
                <button onClick={() => setEmailMode("closed")} className="text-xs text-ink-soft hover:underline">
                  Cancel
                </button>
              </div>
            ) : (
              <div className="border-t border-line pt-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    className="text-xs border border-line rounded-sm px-2 py-1.5"
                  />
                  <input
                    type="time"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    className="text-xs border border-line rounded-sm px-2 py-1.5"
                  />
                  <span className="text-xs text-ink-soft">in</span>
                  <select
                    value={senderTz}
                    onChange={(e) => setSenderTz(e.target.value as "PK" | "EA" | "UK")}
                    className="text-xs border border-line rounded-sm px-2 py-1.5"
                  >
                    <option value="PK">Pakistan Time</option>
                    <option value="EA">East Africa Time</option>
                    <option value="UK">UK Time</option>
                  </select>
                  <span className="text-xs text-ink-soft">(sender's time)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-ink-soft">Recipient's timezone:</span>
                  <select
                    value={recipientTz}
                    onChange={(e) => setRecipientTz(e.target.value as "PK" | "EA" | "UK")}
                    className="text-xs border border-line rounded-sm px-2 py-1.5"
                  >
                    <option value="PK">Pakistan Time</option>
                    <option value="EA">East Africa Time</option>
                    <option value="UK">UK Time</option>
                  </select>
                </div>
                {tzPreview && (
                  <p className="text-xs text-ink-soft">
                    Equivalent local time — PK: {tzPreview.PK} · EA: {tzPreview.EA} · UK: {tzPreview.UK}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleSchedule}
                    disabled={isPending || !scheduleDate || !scheduleTime}
                    className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
                  >
                    Confirm schedule
                  </button>
                  <button onClick={() => setShowSchedule(false)} className="text-xs text-ink-soft hover:underline">
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {sendResult && <p className="mt-2 text-xs text-ink-soft">{sendResult}</p>}

        {showDueForm && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dueInput}
              onChange={(e) => setDueInput(e.target.value)}
              className="text-xs border border-line rounded-sm px-2 py-1.5"
            />
            <button
              onClick={handleSetDueDate}
              disabled={isPending || !dueInput}
              className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
            >
              Save deadline
            </button>
          </div>
        )}

        {showResponsibleForm && (
          <div className="mt-3 space-y-2 border-t border-line pt-3">
            <p className="text-xs text-ink-soft">Assign an internal user, or type an external name/email:</p>
            <select
              value={responsibleChoice}
              onChange={(e) => {
                setResponsibleChoice(e.target.value);
                if (e.target.value) {
                  setExternalName("");
                  setExternalEmail("");
                }
              }}
              className="text-xs border border-line rounded-sm px-2 py-1.5 w-full"
            >
              <option value="">— Select an internal user —</option>
              {internalUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Or: external name"
                value={externalName}
                onChange={(e) => {
                  setExternalName(e.target.value);
                  if (e.target.value) setResponsibleChoice("");
                }}
                className="text-xs border border-line rounded-sm px-2 py-1.5 flex-1 min-w-[140px]"
              />
              <input
                type="email"
                placeholder="External email"
                value={externalEmail}
                onChange={(e) => setExternalEmail(e.target.value)}
                className="text-xs border border-line rounded-sm px-2 py-1.5 flex-1 min-w-[140px]"
              />
            </div>
            <button
              onClick={handleSetResponsible}
              disabled={isPending || (!responsibleChoice && !externalName)}
              className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
            >
              Save responsible person
            </button>
          </div>
        )}

        {documents.length > 0 && (
          <div className="mt-3 pt-3 border-t border-line">
            <p className="text-xs text-ink-soft mb-1.5">Uploaded documents:</p>
            <ul className="space-y-1">
              {documents.map((doc) => (
                <li key={doc.id} className="flex items-center gap-2 text-xs">
                  <a href={`/api/documents/${doc.id}`} className="text-maroon-700 hover:underline">
                    {doc.fileName}
                  </a>
                  {canManage && (
                    <button
                      onClick={() => handleDeleteDocument(doc.id)}
                      disabled={isPending}
                      className="text-ink-soft hover:text-danger"
                      title="Delete this document"
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {canManage && (
          <form
            action={uploadStageDocument}
            className="mt-3 pt-3 border-t border-line flex flex-wrap items-center gap-2"
          >
            <input type="hidden" name="reviewCycleId" value={reviewCycleId} />
            <input type="hidden" name="stageId" value={stage.id} />
            <input type="hidden" name="programId" value={programId} />
            {/* Native file input hidden — its "Choose file" label follows the
                browser's OS locale (e.g. Russian) and can't be restyled via
                CSS, so we drive it from a custom control instead to keep
                the UI consistently in English regardless of the visitor's
                system language. */}
            <input
              ref={fileInputRef}
              type="file"
              name="file"
              accept=".doc,.docx,.pdf,.ppt,.pptx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="hidden"
              required
              onChange={(e) => setSelectedFileName(e.target.files?.[0]?.name ?? null)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs border border-line text-ink-soft px-3 py-1.5 rounded-sm hover:bg-paper-dim"
            >
              Choose file
            </button>
            <span className="text-xs text-ink-soft">{selectedFileName ?? "No file chosen"}</span>
            <button
              type="submit"
              disabled={!selectedFileName}
              className="text-xs border border-navy-700 text-navy-800 px-3 py-1.5 rounded-sm hover:bg-navy-100 disabled:opacity-40"
            >
              Upload document
            </button>
          </form>
        )}

        <div className="mt-3 pt-3 border-t border-line">
          <button onClick={() => setShowNotes((v) => !v)} className="text-xs text-navy-800 hover:underline">
            {notes.length > 0 ? `${notes.length} note${notes.length === 1 ? "" : "s"}` : "Add a note"}
            {showNotes ? " (hide)" : " (show)"}
          </button>
          {showNotes && (
            <div className="mt-2 space-y-2">
              {notes.map((n) => (
                <div key={n.id} className="bg-paper-dim rounded-sm px-3 py-2 text-xs">
                  {editingNoteId === n.id ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={editingNoteText}
                        onChange={(e) => setEditingNoteText(e.target.value)}
                        className="text-xs border border-line rounded-sm px-2 py-1 flex-1 min-w-[160px]"
                      />
                      <button
                        onClick={handleSaveEditedNote}
                        disabled={isPending || !editingNoteText.trim()}
                        className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-2 py-1 rounded-sm disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button onClick={() => setEditingNoteId(null)} className="text-xs text-ink-soft hover:underline">
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-ink">{n.content}</p>
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-ink-soft">
                          — {n.authorName}, {formatDate(n.createdAt)}
                          {n.updatedAt && ` — edited by ${n.authorName} on ${formatDate(n.updatedAt)}`}
                        </p>
                        {n.authorUserId === currentUserId && (
                          <span className="flex gap-2 shrink-0">
                            <button
                              onClick={() => {
                                setEditingNoteId(n.id);
                                setEditingNoteText(n.content);
                              }}
                              className="text-ink-soft hover:text-navy-800 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteNote(n.id)}
                              disabled={isPending}
                              className="text-ink-soft hover:text-danger hover:underline"
                            >
                              Delete
                            </button>
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Leave a note for whoever picks this up next (optional)"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="text-xs border border-line rounded-sm px-2 py-1.5 flex-1 min-w-[200px]"
                />
                <button
                  onClick={handleAddNote}
                  disabled={isPending || !newNote.trim()}
                  className="text-xs bg-navy-800 hover:bg-navy-900 text-white px-3 py-1.5 rounded-sm disabled:opacity-50"
                >
                  Add note
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
