import * as XLSX from "xlsx";
import path from "path";
import { db } from "../lib/db";
import {
  programs,
  reviewCycles,
  workflowStages,
  cycleRoleAssignments,
  artifacts,
  qarcMembers,
  qarcMeetingAttendanceRecords,
  qarcReportReviews,
  qarcMeetingsReference,
  qarcAnnualReports,
  stageNotes,
  users,
} from "../lib/db/schema";
import { WORKFLOW_STAGE_TEMPLATE, WORKFLOW_STAGE_TEMPLATE_CYCLE2PLUS, DIRECTOR_DIRECTORY, ENTITY_NAMES } from "../lib/db/seed-data";
import { eq } from "drizzle-orm";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function excelSerialToDate(serial: unknown): Date | null {
  if (typeof serial !== "number") return null;
  // Excel's epoch is 1899-12-30 in the standard (1900) date system.
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return isNaN(d.getTime()) ? null : d;
}

function clean(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length === 0 ? null : s;
}

function parseEntity(raw: string): { shortCode: string; entityName: string; region: "PK" | "EA" | "UK" } {
  const [codePart, regionPart] = raw.split(",").map((s) => s.trim());
  const region = (regionPart === "PK" || regionPart === "EA" || regionPart === "UK" ? regionPart : "PK") as
    | "PK"
    | "EA"
    | "UK";
  return {
    shortCode: codePart,
    entityName: ENTITY_NAMES[codePart] ?? codePart,
    region,
  };
}

/** Best-effort match of a free-text "PD Name" against the real director
 * directory (which has emails) — last-name substring match only, since
 * that's the most reliable fragment across "Dr. X Y" vs "X Y" formats. */
function matchDirector(pdName: string | null) {
  if (!pdName) return null;
  const normalized = pdName.toLowerCase();
  return (
    DIRECTOR_DIRECTORY.find((d) => normalized.includes(d.lastName.toLowerCase())) ?? null
  );
}

function statusIndicatesComplete(status: string | null): boolean {
  return !!status && /complet/i.test(status);
}
function statusIndicatesStarted(status: string | null): boolean {
  return !!status && /process|initiat/i.test(status) && !/not\s*initiat/i.test(status);
}

// ---------------------------------------------------------------------------
// Stage <-> dataset date-field mapping. Only stages with a reasonably
// confident real-data analog are mapped — the rest are left with no
// dueAt/completedAt from this dataset rather than guessed. See the
// implementation plan discussed in chat (2026-08-18) for the reasoning
// behind each mapping, especially the approximated ones (flagged below).
// ---------------------------------------------------------------------------

const STAGE_DATE_FIELD_MAP: Record<string, string> = {
  INITIATE: "SAR_Initiation",
  SELECT_SA_GROUP: "SAR_TeamEstb",
  SA_TRAINING: "SAR_Training",
  // REPORT_REMINDER_1_SUPPORT: no analog in the dataset — left unmapped.
  REPORT_REMINDER_2_NOMINATIONS: "SAR_Sbm2QAI", // approximation: closest event to this reminder's purpose
  // QAI_REVIEW_REPORT: internal step, no dataset date — left unmapped.
  RELEASE_REPORT_TO_QARC: "SAR_Sbm2QARC",
  EMAIL_VP_REVIEWER_NAMES: "PAR_RvwrNameSbm", // approximation
  EXTERNAL_REVIEWERS_SELECTED: "PAR_RvwrNameAptLtr",
  // RELEASE_DOCS_TO_REVIEWERS, TRAIN_EXTERNAL_REVIEWERS: no analog — unmapped.
  SITE_VISIT: "PAR_Visit",
  PEER_REVIEW_REPORT: "PAR_Report",
  // SUBMIT_PAR_TO_DEAN, DEAN_EVALUATE_RESPONSE_RIP, QARC_SIGNOFF_PAR_RIP:
  // no distinct dataset date — status text is used instead (see below).
  ANNUAL_MONITORING_Y1: "RIP1",
  ANNUAL_MONITORING_Y2: "RIP2",
  ANNUAL_MONITORING_Y3: "RIP3",
  ANNUAL_MONITORING_Y4: "RIP4",
  ANNUAL_MONITORING_Y5: "RIP5",
};

type DateRow = Record<string, unknown>;

function readSheetRaw(wb: XLSX.WorkBook, sheetName: string): unknown[][] {
  const sheet = wb.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as unknown[][];
}

function rowsToObjects(rows: unknown[][], headerRowIndex: number): Record<string, unknown>[] {
  const headers = rows[headerRowIndex] as string[];
  return rows.slice(headerRowIndex + 1).map((row) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = row[i];
    });
    return obj;
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export async function seedFromMasterDataset() {
  const filePath = path.join(__dirname, "..", "data", "QAI_Master_Dataset.xlsx");
  const wb = XLSX.readFile(filePath);

  const [systemAuthor] = await db.select().from(users).where(eq(users.email, "faisal.notta@aku.edu")).limit(1);

  const cycle1Data = rowsToObjects(readSheetRaw(wb, "Cycle1_Data"), 0);
  const cycle2Data = rowsToObjects(readSheetRaw(wb, "Cycle2_Data"), 0);
  const cycle1Dates = rowsToObjects(readSheetRaw(wb, "Cycle1_Dates"), 1);
  const cycle2Dates = rowsToObjects(readSheetRaw(wb, "Cycle2_Dates"), 1);

  // ---- Build a unique programme map, Cycle2 data overwriting Cycle1 where present ----
  type ProgRecord = {
    entity: string;
    program: string;
    launchYear: number | null;
    pdName: string | null;
    poName: string | null;
    sarStatus: string | null;
    sarTeam: string | null;
    parStatus: string | null;
    parReviewers: string | null;
    ripsStatus: string | null;
    docs: Record<string, string | null>;
    cycleNumber: 1 | 2;
  };

  const progMap = new Map<string, ProgRecord>();

  function ingest(rows: Record<string, unknown>[], cycleNumber: 1 | 2) {
    for (const row of rows) {
      const entity = clean(row["Entity"]);
      const program = clean(row["Program"]);
      if (!entity || !program) continue;
      const key = `${entity}|||${program}`;

      const docs: Record<string, string | null> = {};
      for (const [k, v] of Object.entries(row)) {
        if (k.startsWith("Docs_")) docs[k] = clean(v);
      }

      progMap.set(key, {
        entity,
        program,
        launchYear: typeof row["Launch Year"] === "number" ? (row["Launch Year"] as number) : null,
        pdName: clean(row["PD Name"]),
        poName: clean(row["PO Name"]),
        sarStatus: clean(row["SAR_Status"]),
        sarTeam: clean(row["SAR_Team(Names)"]),
        parStatus: clean(row["PAR_Status"]),
        parReviewers: clean(row["PAR_Reviewers"]),
        ripsStatus: clean(row["RIPs_Status"]),
        docs,
        cycleNumber,
      });
    }
  }
  ingest(cycle1Data, 1);
  ingest(cycle2Data, 2); // overwrites Cycle1 entries for the same programme — Cycle2 is more current

  console.log(`Master dataset: ${progMap.size} unique real programmes found.`);

  // Kept separately (not overwritten by Cycle2) so we can detect
  // programmes whose FIRST cycle was fully completed but would otherwise
  // be hidden because Cycle2 (barely started) became the primary record.
  const cycle1OnlyMap = new Map<string, ProgRecord>();
  ingestInto(cycle1OnlyMap, cycle1Data, 1);

  function ingestInto(target: Map<string, ProgRecord>, rows: Record<string, unknown>[], cycleNumber: 1 | 2) {
    for (const row of rows) {
      const entity = clean(row["Entity"]);
      const program = clean(row["Program"]);
      if (!entity || !program) continue;
      const key = `${entity}|||${program}`;
      const docs: Record<string, string | null> = {};
      for (const [k, v] of Object.entries(row)) {
        if (k.startsWith("Docs_")) docs[k] = clean(v);
      }
      target.set(key, {
        entity,
        program,
        launchYear: typeof row["Launch Year"] === "number" ? (row["Launch Year"] as number) : null,
        pdName: clean(row["PD Name"]),
        poName: clean(row["PO Name"]),
        sarStatus: clean(row["SAR_Status"]),
        sarTeam: clean(row["SAR_Team(Names)"]),
        parStatus: clean(row["PAR_Status"]),
        parReviewers: clean(row["PAR_Reviewers"]),
        ripsStatus: clean(row["RIPs_Status"]),
        docs,
        cycleNumber,
      });
    }
  }

  // ---- Build a date-lookup, Cycle2 dates overwriting Cycle1 ----
  const dateMap = new Map<string, DateRow>();
  function ingestDates(rows: Record<string, unknown>[]) {
    for (const row of rows) {
      const entity = clean(row["Entity"]);
      const program = clean(row["Program"]);
      if (!entity || !program) continue;
      dateMap.set(`${entity}|||${program}`, row);
    }
  }
  ingestDates(cycle1Dates);
  ingestDates(cycle2Dates);

  // ---- Wipe existing programme data (cascades to cycles/stages/etc.) ----
  await db.delete(programs);
  console.log("Cleared existing programme records.");

  let seededCount = 0;

  for (const [key, prog] of progMap) {
    const { shortCode, entityName, region } = parseEntity(prog.entity);

    const [program] = await db
      .insert(programs)
      .values({
        name: prog.program,
        entityName,
        entityShortCode: shortCode,
        region,
        level: null, // not reliably derivable from the dataset — left honest/null
        yearOfCommencement: prog.launchYear,
      })
      .returning();

    const [cycle] = await db
      .insert(reviewCycles)
      .values({
        programId: program.id,
        cycleNumber: prog.cycleNumber,
        status: "active",
        currentStageSequence: 1,
      })
      .returning();

    // ---- Determine per-stage status from SAR/PAR/RIPs status text ----
    const sarDone = statusIndicatesComplete(prog.sarStatus);
    const parDone = statusIndicatesComplete(prog.parStatus);
    const parStarted = statusIndicatesStarted(prog.parStatus);

    let ripCompletedCount = 0;
    let ripInProgressIndex: number | null = null;
    if (prog.ripsStatus) {
      if (/all rips completed/i.test(prog.ripsStatus)) {
        ripCompletedCount = 5;
      } else {
        const m = prog.ripsStatus.match(/rip\s*(\d)/i);
        if (m) {
          const n = parseInt(m[1], 10);
          ripCompletedCount = n - 1;
          ripInProgressIndex = n;
        }
      }
    }
    const dendResponseDone = ripCompletedCount > 0 || ripInProgressIndex !== null;

    const dateRow = dateMap.get(key);

    // Cycle 1 stays the original 21 steps; Cycle 2+ gets the 5 additional
    // QARC Response steps (real T9 template), per explicit instruction
    // (2026-08-21) — applies to every real programme, not just future ones.
    const stageTemplateForThisCycle = prog.cycleNumber >= 2 ? WORKFLOW_STAGE_TEMPLATE_CYCLE2PLUS : WORKFLOW_STAGE_TEMPLATE;

    const stageRows = stageTemplateForThisCycle.map((s) => {
      let status: "completed" | "in_progress" | "pending" = "pending";
      let dueAt: Date | null = null;
      let completedAt: Date | null = null;

      // QARC Response steps are new — no source data exists for them.
      // Treat as completed only if their paired annual-monitoring year
      // was itself completed (keeps a "fully done" cycle fully done);
      // otherwise pending, same as any not-yet-reached step.
      const qarcResponseMatch = s.stageCode.match(/QARC_RESPONSE_Y(\d)/);
      if (qarcResponseMatch) {
        const yearNum = parseInt(qarcResponseMatch[1], 10);
        status = yearNum <= ripCompletedCount ? "completed" : "pending";
        return {
          reviewCycleId: cycle.id,
          sequenceNumber: s.sequenceNumber,
          stageCode: s.stageCode,
          title: s.title,
          ownerRole: s.ownerRole,
          status,
          dueAt: null,
          completedAt: null,
          _bulkCompletedNoDate: false,
        };
      }

      // Status text-based bulk determination first...
      if (["INITIATE", "SELECT_SA_GROUP", "SA_TRAINING", "REPORT_REMINDER_1_SUPPORT", "REPORT_REMINDER_2_NOMINATIONS", "QAI_REVIEW_REPORT", "RELEASE_REPORT_TO_QARC"].includes(s.stageCode)) {
        if (sarDone) status = "completed";
      }
      if (["EMAIL_VP_REVIEWER_NAMES", "EXTERNAL_REVIEWERS_SELECTED", "RELEASE_DOCS_TO_REVIEWERS", "TRAIN_EXTERNAL_REVIEWERS", "SITE_VISIT", "PEER_REVIEW_REPORT", "SUBMIT_PAR_TO_DEAN"].includes(s.stageCode)) {
        if (parDone) status = "completed";
        else if (parStarted && ["EMAIL_VP_REVIEWER_NAMES", "EXTERNAL_REVIEWERS_SELECTED"].includes(s.stageCode)) status = "in_progress";
      }
      if (["DEAN_EVALUATE_RESPONSE_RIP", "QARC_SIGNOFF_PAR_RIP"].includes(s.stageCode)) {
        if (dendResponseDone) status = "completed";
      }
      const yearMatch = s.stageCode.match(/ANNUAL_MONITORING_Y(\d)/);
      if (yearMatch) {
        const yearNum = parseInt(yearMatch[1], 10);
        if (yearNum <= ripCompletedCount) status = "completed";
        else if (yearNum === ripInProgressIndex) status = "in_progress";
      }

      // ...then overlay precise dates from the dataset where we have a mapped field.
      const fieldSuffix = STAGE_DATE_FIELD_MAP[s.stageCode];
      let hasPreciseDate = false;
      if (fieldSuffix && dateRow) {
        const target = excelSerialToDate(dateRow[`TDate_${fieldSuffix}`]);
        const actual = excelSerialToDate(dateRow[`Date_${fieldSuffix}`]);
        if (target) dueAt = target;
        if (actual) {
          completedAt = actual;
          status = "completed"; // a real actual date is the strongest evidence of completion
          hasPreciseDate = true;
        }
      }

      return {
        reviewCycleId: cycle.id,
        sequenceNumber: s.sequenceNumber,
        stageCode: s.stageCode,
        title: s.title,
        ownerRole: s.ownerRole,
        status,
        dueAt,
        completedAt,
        _bulkCompletedNoDate: status === "completed" && !hasPreciseDate, // internal tracking only, stripped before insert
      };
    });

    // First non-completed stage becomes "in_progress" (the current stage),
    // unless a later stage was already explicitly marked in_progress above.
    const alreadyInProgress = stageRows.some((s) => s.status === "in_progress");
    if (!alreadyInProgress) {
      const firstPending = stageRows.find((s) => s.status === "pending");
      if (firstPending) firstPending.status = "in_progress";
    }
    const currentStage = stageRows.find((s) => s.status === "in_progress");
    const allCompleted = stageRows.every((s) => s.status === "completed");

    const insertedStages = await db
      .insert(workflowStages)
      .values(stageRows.map(({ _bulkCompletedNoDate, ...row }) => row))
      .returning();

    await db
      .update(reviewCycles)
      .set({
        currentStageSequence: currentStage?.sequenceNumber ?? stageRows.length,
        status: allCompleted ? "completed" : "active",
      })
      .where(eq(reviewCycles.id, cycle.id));

    // Transparency note: whenever any step was marked complete based on
    // the overall SAR/PAR/RIP status text rather than a specific recorded
    // date, say so on the first stage — this is what shows up when someone
    // clicks into the programme, per explicit instruction (2026-08-18).
    const bulkCompletedTitles = stageRows.filter((s) => s._bulkCompletedNoDate).map((s) => s.title);
    const firstStage = insertedStages.find((s) => s.sequenceNumber === 1);
    if (bulkCompletedTitles.length > 0 && systemAuthor && firstStage) {
      await db.insert(stageNotes).values({
        workflowStageId: firstStage.id,
        authorUserId: systemAuthor.id,
        content: `Marked complete based on overall SAR/PAR/RIP status from AKU's master dataset (2026-08-18) — the following ${bulkCompletedTitles.length} step(s) don't have a specific recorded date, only the aggregate status: ${bulkCompletedTitles.join(", ")}.`,
      });
    }

    // ---- Programme Director assignment (real name; real email only if it
    // matches our known director directory) ----
    if (prog.pdName) {
      const director = matchDirector(prog.pdName);
      await db.insert(cycleRoleAssignments).values({
        reviewCycleId: cycle.id,
        role: "PROGRAMME_DIRECTOR",
        externalName: prog.pdName,
        externalEmail: director?.email ?? null,
      });
    }

    // ---- Real documents (SAR/PAR/RIP), linked via their actual Drive URLs ----
    const stageByCode = new Map(stageRows.map((s) => [s.stageCode, s]));
    const docFields: [string, string][] = [
      ["Docs_SAR", "RELEASE_REPORT_TO_QARC"],
      ["Docs_PAR", "PEER_REVIEW_REPORT"],
      ["Docs_RIP1", "ANNUAL_MONITORING_Y1"],
      ["Docs_RIP2", "ANNUAL_MONITORING_Y2"],
      ["Docs_RIP3", "ANNUAL_MONITORING_Y3"],
      ["Docs_RIP4", "ANNUAL_MONITORING_Y4"],
      ["Docs_RIP5", "ANNUAL_MONITORING_Y5"],
    ];
    for (const [docKey, stageCode] of docFields) {
      const url = prog.docs[docKey];
      if (!url) continue;
      const stage = stageByCode.get(stageCode);
      await db.insert(artifacts).values({
        reviewCycleId: cycle.id,
        artifactType: docKey.includes("SAR") ? "SAR" : docKey.includes("PAR") ? "PAR" : "IMPROVEMENT_PLAN_ENTRY",
        fileUrl: url.split(",")[0].split(";")[0], // some cells contain multiple comma/semicolon-separated links — first one only
        status: "submitted",
        notes:
          docKey === "Docs_SAR" && prog.sarTeam
            ? `SA team: ${prog.sarTeam}`
            : docKey === "Docs_PAR" && prog.parReviewers
            ? `Reviewers: ${prog.parReviewers}`
            : null,
      });
    }

    seededCount++;
  }

  console.log(`Seeded ${seededCount} real programmes from the master dataset.`);

  // ---------------------------------------------------------------------
  // Hidden-history fix (2026-08-18): a programme whose FIRST review cycle
  // was fully completed (SAR done, PAR done, "All RIPs Completed") but
  // which also has Cycle 2 data — meaning Cycle 2 became the primary
  // record above and Cycle 1's completion would otherwise be invisible —
  // gets that completed first cycle added back as its own historical
  // record. This only adds cycles that are genuinely, verifiably complete
  // in the source data; it does not touch anything still in progress.
  // ---------------------------------------------------------------------
  let hiddenHistoryFixed = 0;
  for (const [key, prog] of progMap) {
    if (prog.cycleNumber !== 2) continue; // only relevant when Cycle 2 became primary
    const cycle1Row = cycle1OnlyMap.get(key);
    if (!cycle1Row) continue;

    const sarDone = statusIndicatesComplete(cycle1Row.sarStatus);
    const parDone = statusIndicatesComplete(cycle1Row.parStatus);
    const ripsAllDone = cycle1Row.ripsStatus ? /all rips completed/i.test(cycle1Row.ripsStatus) : false;
    if (!(sarDone && parDone && ripsAllDone)) continue;

    const { region } = parseEntity(prog.entity);
    const [program] = await db
      .select()
      .from(programs)
      .where(eq(programs.name, prog.program))
      .limit(1); // programme names are unique per our seeding above
    if (!program) continue;

    const [historicalCycle] = await db
      .insert(reviewCycles)
      .values({
        programId: program.id,
        cycleNumber: 1,
        status: "completed",
        currentStageSequence: 21,
      })
      .returning();

    const date1Row = dateMap.get(key); // note: dateMap was overwritten by Cycle2 too — best-effort only
    const historicalStages = WORKFLOW_STAGE_TEMPLATE.map((s) => ({
      reviewCycleId: historicalCycle.id,
      sequenceNumber: s.sequenceNumber,
      stageCode: s.stageCode,
      title: s.title,
      ownerRole: s.ownerRole,
      status: "completed" as const,
      dueAt: null,
      completedAt: null,
    }));
    const insertedHistorical = await db.insert(workflowStages).values(historicalStages).returning();

    const [director] = [matchDirector(cycle1Row.pdName)];
    if (cycle1Row.pdName) {
      await db.insert(cycleRoleAssignments).values({
        reviewCycleId: historicalCycle.id,
        role: "PROGRAMME_DIRECTOR",
        externalName: cycle1Row.pdName,
        externalEmail: director?.email ?? null,
      });
    }

    const firstHistoricalStage = insertedHistorical.find((s) => s.sequenceNumber === 1);
    if (firstHistoricalStage && systemAuthor) {
      await db.insert(stageNotes).values({
        workflowStageId: firstHistoricalStage.id,
        authorUserId: systemAuthor.id,
        content: `This is the programme's first review cycle, restored from AKU's master dataset (2026-08-18) — SAR, PAR, and all improvement-plan monitoring were confirmed complete, but individual per-step dates were not separately recorded for this earlier cycle. A second, newer review cycle for this programme is tracked separately.`,
      });
    }

    hiddenHistoryFixed++;
  }
  if (hiddenHistoryFixed > 0) {
    console.log(`Restored ${hiddenHistoryFixed} fully-completed first review cycle(s) that were otherwise hidden by a newer, in-progress second cycle.`);
  }

  // -----------------------------------------------------------------------
  // QARC backend reference data
  // -----------------------------------------------------------------------

  const qarcRows = readSheetRaw(wb, "QARC_members");
  const meetingDatesHeader = qarcRows[0] as unknown[];
  const memberHeader = qarcRows[1] as string[];
  const meetingColumns: { index: number; label: string; date: Date | null }[] = [];
  memberHeader.forEach((h, i) => {
    if (h && h.startsWith("Meeting")) {
      meetingColumns.push({ index: i, label: h, date: excelSerialToDate(meetingDatesHeader[i]) });
    }
  });

  let memberCount = 0;
  let attendanceCount = 0;
  for (const row of qarcRows.slice(2)) {
    const name = clean(row[0]);
    if (!name) continue;
    const [member] = await db
      .insert(qarcMembers)
      .values({
        name,
        entity: clean(row[1]),
        joinDate: excelSerialToDate(row[2]),
        appointmentLetterUrl: clean(row[3]),
        retirementDate: excelSerialToDate(row[4]),
        status: clean(row[5]),
      })
      .returning();
    memberCount++;

    for (const col of meetingColumns) {
      const cell = clean(row[col.index]);
      if (!cell) continue; // blank = not yet a member at that meeting, not "absent"
      await db.insert(qarcMeetingAttendanceRecords).values({
        qarcMemberId: member.id,
        meetingLabel: col.label,
        meetingDate: col.date,
        present: cell.toLowerCase() === "present",
      });
      attendanceCount++;
    }
  }
  console.log(`Seeded ${memberCount} QARC members, ${attendanceCount} attendance records.`);

  const reviewRows = rowsToObjects(readSheetRaw(wb, "QARC_Rprt_Rvw"), 0);
  let reviewCount = 0;
  for (const row of reviewRows) {
    const memberName = clean(row["Member Name"]);
    if (!memberName) continue;
    await db.insert(qarcReportReviews).values({
      memberName,
      reportType: clean(row["Report"]),
      entity: clean(row["Entity"]),
      program: clean(row["Program"]),
      reviewMonth: excelSerialToDate(row["Month"]),
      comments: clean(row["Comments"]),
    });
    reviewCount++;
  }
  console.log(`Seeded ${reviewCount} QARC report-review log entries.`);

  const meetingRefRows = rowsToObjects(readSheetRaw(wb, "QARC_meetings"), 0);
  let meetingRefCount = 0;
  for (const row of meetingRefRows) {
    const label = clean(row["Meeting#"]);
    if (!label) continue;
    await db.insert(qarcMeetingsReference).values({
      meetingLabel: label,
      meetingDate: excelSerialToDate(row["Date"]),
      agenda: clean(row["Agenda"]),
      minutesUrl: clean(row["Meeting Minutes"]),
      actionItems: clean(row["Action Items"]),
    });
    meetingRefCount++;
  }
  console.log(`Seeded ${meetingRefCount} QARC meeting reference records.`);

  const annualReportRows = rowsToObjects(readSheetRaw(wb, "QARC_annual_reports"), 0);
  let annualReportCount = 0;
  for (const row of annualReportRows) {
    const year = row["Year"];
    if (typeof year !== "number") continue;
    await db.insert(qarcAnnualReports).values({
      year,
      reportUrl: clean(row["Report"]),
    });
    annualReportCount++;
  }
  console.log(`Seeded ${annualReportCount} QARC annual report references.`);
}
