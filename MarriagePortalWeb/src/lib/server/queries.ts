import "server-only";
import { sql } from "./db";
import { getApprovalChecklist } from "./checklist";
import { canApproveLevel } from "./approvers";
import { verificationKeyChanges } from "./key-changes";
import type {
  AdminUser,
  AdminContactRequest,
  CreateInterestInput,
  CreateProfileInput,
  CreateUserInput,
  Interest,
  InterestReminder,
  InterestStatus,
  MemberInterest,
  ContactRequest,
  ContactRequestStatus,
  ContactReveal,
  MemberValidation,
  RequestType,
  PagedResult,
  OwnProfileDetail,
  ProfileDetail,
  ProfileListItem,
  ProfileStats,
  ProfileInsights,
  InsightProfile,
  SubmitterDetails,
  SuccessStory,
  UpdateProfileInput,
} from "@/lib/types";
import { isOldUndisclosedMarker, normalizePartnerCaste, ownCasteValue } from "@/lib/caste";

// ---------- helpers ----------
function computeAge(dob: unknown): number | null {
  if (!dob) return null;
  const d = new Date(dob as string);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - d.getUTCFullYear();
  const m = today.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < d.getUTCDate())) age--;
  return age >= 0 ? age : null;
}

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? null : String(v));

/** Parse the stored submitter-consent JSON (text column) back into an object, tolerating bad data. */
function parseSubmitter(v: unknown): SubmitterDetails | null {
  if (v == null) return null;
  try {
    return JSON.parse(String(v)) as SubmitterDetails;
  } catch {
    return null;
  }
}

function toListItem(r: Row): ProfileListItem {
  return {
    id: r.Id as string,
    referenceId: r.ReferenceId as string,
    ownerMemberId: (r.OwnerMemberId as string) ?? null,
    fullName: r.FullName as string,
    gender: r.Gender as ProfileListItem["gender"],
    age: computeAge(r.DateOfBirth),
    height: s(r.Height),
    denomination: r.Denomination as string,
    congregation: r.Congregation as string,
    education: s(r.Education),
    profession: s(r.Profession),
    city: s(r.City),
    mainPhotoUrl: s(r.MainPhotoUrl),
    status: r.Status as ProfileListItem["status"],
    testimonyStatus: s(r.TestimonyStatus),
    createdAt: new Date(r.CreatedAt as string).toISOString(),
  };
}

function toDetail(r: Row): ProfileDetail {
  return {
    ...toListItem(r),
    createdFor: r.CreatedFor as string,
    lookingFor: r.LookingFor as string,
    membershipNo: s(r.MembershipNo),
    mobile: s(r.Mobile),
    mobile2: s(r.Mobile2),
    dateOfBirth: r.DateOfBirth ? new Date(r.DateOfBirth as string).toISOString().slice(0, 10) : null,
    email: s(r.Email),
    maritalStatus: r.MaritalStatus as string,
    motherTongue: r.MotherTongue as string,
    caste: ownCasteValue(s(r.Caste)),
    casteHidden: r.CasteHidden === true || isOldUndisclosedMarker(s(r.Caste)),
    nativePlace: s(r.NativePlace),
    homeParish: r.HomeParish as string,
    presbyterName: s(r.PresbyterName),
    presbyterContact: s(r.PresbyterContact),
    refereeName: s(r.RefereeName),
    refereeContact: s(r.RefereeContact),
    localReferenceName: s(r.LocalReferenceName),
    localReferenceContact: s(r.LocalReferenceContact),
    aboutFaith: s(r.AboutFaith),
    expectations: s(r.Expectations),
    partnerCaste: normalizePartnerCaste(s(r.PartnerCaste)),
    partnerDenomination: s(r.PartnerDenomination),
    partnerEducation: s(r.PartnerEducation),
    partnerProfession: s(r.PartnerProfession),
    salary: s(r.Salary),
    company: s(r.Company),
    workLocation: s(r.WorkLocation),
    fatherName: s(r.FatherName),
    fatherOccupation: s(r.FatherOccupation),
    motherName: s(r.MotherName),
    motherOccupation: s(r.MotherOccupation),
    siblingsDetails: s(r.SiblingsDetails),
    testimony: s(r.Testimony),
    testimonyVideoUrl: s(r.TestimonyVideoUrl),
    marriageDate: r.MarriageDate ? new Date(r.MarriageDate as string).toISOString().slice(0, 10) : null,
    submitterDetails: parseSubmitter(r.SubmitterDetails),
    statusNote: s(r.StatusNote),
    approvalLevel: Number(r.ApprovalLevel ?? 0),
    createdAt: new Date(r.CreatedAt as string).toISOString(),
  };
}

const LIST_COLS = sql`"Id","ReferenceId","OwnerMemberId","FullName","Gender","DateOfBirth","Height","Denomination","Congregation","Education","Profession","City","MainPhotoUrl","Status","TestimonyStatus","CreatedAt"`;
const DETAIL_COLS = sql`"Id","ReferenceId","OwnerMemberId","MembershipNo","CreatedFor","LookingFor","Mobile","Mobile2","Email","FullName","Gender","DateOfBirth","Height","MaritalStatus","MotherTongue","Caste","CasteHidden","NativePlace","Denomination","HomeParish","Congregation","PresbyterName","PresbyterContact","RefereeName","RefereeContact","LocalReferenceName","LocalReferenceContact","AboutFaith","Expectations","PartnerCaste","PartnerDenomination","PartnerEducation","PartnerProfession","Education","Profession","City","Salary","Company","WorkLocation","FatherName","FatherOccupation","MotherName","MotherOccupation","SiblingsDetails","Testimony","TestimonyVideoUrl","MarriageDate","TestimonyStatus","SubmitterDetails","MainPhotoUrl","Status","StatusNote","ApprovalLevel","CreatedAt"`;

// ---------- profiles ----------
export interface ProfileQuery {
  gender?: string;
  denomination?: string | string[];
  congregation?: string | string[];
  status?: string;
  excludeStatus?: string; // omit a status from the results (e.g. hide Committed from the main list)
  live?: boolean;
  /** Leave out this member's own listing(s) (the member Browse page never shows the viewer themself). */
  excludeOwnerMemberId?: string;
  page?: number;
  pageSize?: number;
  /** Include each listing's photo URL. Off by default so member-facing lists never leak
   *  photos - a photo is only revealed on the profile page after the owner approves. */
  includePhotos?: boolean;
}

/** Normalise a filter value that may be a single string, a comma-list, or an array into a clean string[]. */
function toList(v: string | string[] | undefined): string[] {
  if (!v) return [];
  const arr = Array.isArray(v) ? v : v.split(",");
  return arr.map((x) => x.trim()).filter(Boolean);
}

export async function browseProfiles(q: ProfileQuery): Promise<PagedResult<ProfileListItem>> {
  const page = q.page && q.page > 0 ? q.page : 1;
  const pageSize = q.pageSize && q.pageSize >= 1 && q.pageSize <= 100 ? q.pageSize : 24;

  const denoms = toList(q.denomination);
  const congs = toList(q.congregation);

  let where = sql`"IsDeleted" = false`;
  if (q.gender) where = sql`${where} AND "Gender" = ${q.gender}`;
  if (denoms.length) where = sql`${where} AND "Denomination" = ANY(${denoms})`;
  if (congs.length) where = sql`${where} AND "Congregation" = ANY(${congs})`;
  if (q.status) where = sql`${where} AND "Status" = ${q.status}`;
  if (q.excludeStatus) where = sql`${where} AND "Status" <> ${q.excludeStatus}`;
  if (q.live) where = sql`${where} AND ("Status" = 'Verified' OR "Status" = 'Active')`;
  if (q.excludeOwnerMemberId) where = sql`${where} AND "OwnerMemberId" IS DISTINCT FROM ${q.excludeOwnerMemberId}`;

  const countRows = await sql`SELECT count(*)::int AS count FROM "TblProfiles" WHERE ${where}`;
  const total = Number(countRows[0].count);

  const rows = await sql`
    SELECT ${LIST_COLS} FROM "TblProfiles"
    WHERE ${where}
    ORDER BY "CreatedAt" DESC
    OFFSET ${(page - 1) * pageSize} LIMIT ${pageSize}`;

  const items = rows.map((r) => toListItem(r as Row));
  // Photos are private: strip them from list results unless explicitly requested (admin views).
  if (!q.includePhotos) for (const it of items) it.mainPhotoUrl = null;
  return { items, total, page, pageSize };
}

export async function getProfile(id: string): Promise<ProfileDetail | null> {
  const rows = await sql`SELECT ${DETAIL_COLS} FROM "TblProfiles" WHERE "Id" = ${id} AND "IsDeleted" = false LIMIT 1`;
  return rows.length ? toDetail(rows[0] as Row) : null;
}

export async function getStats(): Promise<ProfileStats> {
  const rows = await sql`SELECT "Status", count(*)::int AS c FROM "TblProfiles" WHERE "IsDeleted" = false GROUP BY "Status"`;
  const by: Record<string, number> = {};
  for (const r of rows) by[r.Status as string] = Number(r.c);
  // Only verified/live profiles count as "available" brides and grooms.
  const g = (await sql`
    SELECT count(*) FILTER (WHERE "Gender" = 'Female')::int AS brides,
           count(*) FILTER (WHERE "Gender" = 'Male')::int AS grooms
    FROM "TblProfiles" WHERE "IsDeleted" = false AND "Status" IN ('Verified', 'Active')`)[0];
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  return {
    total,
    pending: by["Pending"] ?? 0,
    verified: by["Verified"] ?? 0,
    active: by["Active"] ?? 0,
    suspended: by["Suspended"] ?? 0,
    brides: Number(g.brides),
    grooms: Number(g.grooms),
  };
}

/**
 * Count a member opening someone else's profile, once per profile, member and UAE day (a repeat
 * on the same day only bumps "ViewCount"). Never throws: a failed count must not break the page.
 */
export async function recordProfileView(profileId: string, viewerMemberId: string): Promise<void> {
  try {
    await sql`
      INSERT INTO "TblProfileViews" ("ProfileId", "ViewerMemberId", "ViewDate")
      VALUES (${profileId}, ${viewerMemberId}, (now() AT TIME ZONE 'Asia/Dubai')::date)
      ON CONFLICT ("ProfileId", "ViewerMemberId", "ViewDate")
      DO UPDATE SET "ViewCount" = "TblProfileViews"."ViewCount" + 1, "LastViewedAt" = now()`;
  } catch (e) {
    console.error("recordProfileView failed", e);
  }
}

/**
 * Admin Profile Dashboard: the profiles with the most contact/photo requests, views and
 * expressions of interest, over the last `days` days (null = all time), optionally for one gender.
 * Only live (not deleted) profiles are listed.
 */
export async function getProfileInsights(days: number | null, gender: "Male" | "Female" | null, limit = 10): Promise<ProfileInsights> {
  const since = days ? new Date(Date.now() - days * 24 * 60 * 60 * 1000) : null;
  const sinceDay = since ? sql`AND v."ViewDate" >= (${since}::timestamptz AT TIME ZONE 'Asia/Dubai')::date` : sql``;
  const sinceReq = since ? sql`AND c."CreatedAt" >= ${since}` : sql``;
  const sinceInt = since ? sql`AND i."CreatedAt" >= ${since}` : sql``;
  const g = gender ? sql`AND p."Gender" = ${gender}` : sql``;

  const profileCols = sql`p."Id" AS "ProfileId", p."FullName", p."ReferenceId", p."Gender", p."Congregation", p."Status", p."MainPhotoUrl"`;
  const toItem = (r: Record<string, unknown>, detail: string): InsightProfile => ({
    profileId: r.ProfileId as string,
    fullName: (r.FullName as string) ?? "",
    referenceId: (r.ReferenceId as string) ?? "",
    gender: (r.Gender as string) ?? null,
    congregation: (r.Congregation as string) ?? null,
    status: (r.Status as string) ?? null,
    mainPhotoUrl: (r.MainPhotoUrl as string) ?? null,
    count: Number(r.n),
    detail,
  });
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const [contacted, viewed, interest, totals, first] = await Promise.all([
    // Contact-number and photo requests received (withdrawn ones excluded)
    sql`
      SELECT ${profileCols}, count(*)::int AS n,
             count(*) FILTER (WHERE c."RequestType" = 'Photo')::int AS photo,
             count(*) FILTER (WHERE coalesce(c."RequestType", 'Contact') <> 'Photo')::int AS contact,
             count(*) FILTER (WHERE c."Status" = 'Approved')::int AS approved
      FROM "TblContactRequests" c JOIN "TblProfiles" p ON p."Id" = c."ProfileId"
      WHERE c."IsDeleted" = false AND c."Status" <> 'Cancelled' AND p."IsDeleted" = false ${sinceReq} ${g}
      GROUP BY p."Id" ORDER BY n DESC, approved DESC, p."FullName" LIMIT ${limit}`,
    // Views: different members who opened the profile, then total opens
    sql`
      SELECT ${profileCols}, count(DISTINCT v."ViewerMemberId")::int AS n, sum(v."ViewCount")::int AS opens
      FROM "TblProfileViews" v JOIN "TblProfiles" p ON p."Id" = v."ProfileId"
      WHERE p."IsDeleted" = false ${sinceDay} ${g}
      GROUP BY p."Id" ORDER BY n DESC, opens DESC, p."FullName" LIMIT ${limit}`,
    // Expressions of interest received
    sql`
      SELECT ${profileCols}, count(*)::int AS n,
             count(*) FILTER (WHERE i."Status" = 'Accepted')::int AS accepted,
             count(*) FILTER (WHERE i."Status" = 'Awaiting')::int AS pending,
             count(*) FILTER (WHERE i."Status" = 'Declined')::int AS declined
      FROM "TblInterests" i JOIN "TblProfiles" p ON p."Id" = i."ToProfileId"
      WHERE i."IsDeleted" = false AND p."IsDeleted" = false ${sinceInt} ${g}
      GROUP BY p."Id" ORDER BY n DESC, accepted DESC, p."FullName" LIMIT ${limit}`,
    sql`
      SELECT
        (SELECT coalesce(sum(v."ViewCount"), 0)::int FROM "TblProfileViews" v JOIN "TblProfiles" p ON p."Id" = v."ProfileId"
          WHERE p."IsDeleted" = false ${sinceDay} ${g}) AS views,
        (SELECT count(DISTINCT v."ViewerMemberId")::int FROM "TblProfileViews" v JOIN "TblProfiles" p ON p."Id" = v."ProfileId"
          WHERE p."IsDeleted" = false ${sinceDay} ${g}) AS viewers,
        (SELECT count(*)::int FROM "TblContactRequests" c JOIN "TblProfiles" p ON p."Id" = c."ProfileId"
          WHERE c."IsDeleted" = false AND c."Status" <> 'Cancelled' AND p."IsDeleted" = false ${sinceReq} ${g}) AS requests,
        (SELECT count(*)::int FROM "TblInterests" i JOIN "TblProfiles" p ON p."Id" = i."ToProfileId"
          WHERE i."IsDeleted" = false AND p."IsDeleted" = false ${sinceInt} ${g}) AS interests`,
    sql`SELECT to_char(min("ViewDate"), 'YYYY-MM-DD') AS d FROM "TblProfileViews"`,
  ]);

  const t = totals[0] ?? {};
  return {
    days,
    gender,
    totals: { views: Number(t.views ?? 0), viewers: Number(t.viewers ?? 0), requests: Number(t.requests ?? 0), interests: Number(t.interests ?? 0) },
    viewsTrackedSince: (first[0]?.d as string) ?? null,
    mostContacted: contacted.map((r) =>
      toItem(r, `${r.photo} photo · ${r.contact} contact · ${r.approved} approved`)),
    mostViewed: viewed.map((r) =>
      toItem(r, plural(Number(r.opens), "view", "views") + " in total")),
    mostInterest: interest.map((r) =>
      toItem(r, [[r.accepted, "accepted"], [r.pending, "pending"], [r.declined, "declined"]]
        .filter(([n]) => Number(n) > 0).map(([n, w]) => `${n} ${w}`).join(" · "))),
  };
}

/** "Prefer not to disclose" chosen (an old form may still send the old marker as the caste). */
function casteHiddenValue(dto: { caste?: string | null; casteHidden?: boolean }): boolean {
  return dto.casteHidden === true || isOldUndisclosedMarker(dto.caste);
}

/** Distinct caste values already on file, for the registration/edit autocomplete. */
export async function getDistinctCastes(): Promise<string[]> {
  const rows = await sql`
    SELECT DISTINCT trim("Caste") AS caste FROM "TblProfiles"
    WHERE "Caste" IS NOT NULL AND trim("Caste") <> '' AND "Caste" NOT IN ('Caste No Bar', 'Prefer Not to Disclose') AND "IsDeleted" = false
    ORDER BY caste ASC`;
  return rows.map((r) => r.caste as string);
}

export async function createProfile(dto: CreateProfileInput, ownerMemberId: string | null): Promise<ProfileDetail> {
  // Reference IDs are a continuous CSInnnn series: take the highest number ever assigned
  // (including soft-deleted rows) and add 1, so a deletion never causes a number to be reused.
  const maxRow = await sql`
    SELECT COALESCE(MAX(CAST(SUBSTRING("ReferenceId" FROM 4) AS INTEGER)), 2000) AS m
    FROM "TblProfiles" WHERE "ReferenceId" ~ '^CSI[0-9]+$'`;
  const referenceId = `CSI${Number(maxRow[0].m) + 1}`;
  const id = crypto.randomUUID();

  await sql`
    INSERT INTO "TblProfiles"
      ("Id","ReferenceId","MembershipNo","OwnerMemberId","CreatedFor","LookingFor","Mobile","Mobile2","Email","FullName","Gender",
       "DateOfBirth","Height","MaritalStatus","MotherTongue","Caste","CasteHidden","NativePlace","Denomination","HomeParish","Congregation","PresbyterName","PresbyterContact","RefereeName","RefereeContact","LocalReferenceName","LocalReferenceContact","AboutFaith","Expectations",
       "PartnerCaste","PartnerDenomination","PartnerEducation","PartnerProfession","Education","Profession","City","Salary","Company","WorkLocation","FatherName","FatherOccupation","MotherName","MotherOccupation","SiblingsDetails","SubmitterDetails","MainPhotoUrl","Status","CreatedAt","IsDeleted")
    VALUES
      (${id}, ${referenceId}, ${dto.membershipNo ?? null}, ${ownerMemberId}, ${dto.createdFor ?? "Self"},
       ${dto.lookingFor ?? "Bride"}, ${dto.mobile ?? ""}, ${dto.mobile2 ?? null}, ${dto.email ?? null}, ${dto.fullName}, ${dto.gender},
       ${dto.dateOfBirth ?? null}, ${dto.height ?? null}, ${dto.maritalStatus ?? "Never married"},
       ${dto.motherTongue ?? "Tamil"}, ${ownCasteValue(dto.caste)}, ${casteHiddenValue(dto)}, ${dto.nativePlace ?? null}, ${dto.denomination ?? "CSI"}, ${dto.homeParish ?? ""},
       ${dto.congregation ?? "Dubai"}, ${dto.presbyterName ?? null}, ${dto.presbyterContact ?? null}, ${dto.refereeName ?? null}, ${dto.refereeContact ?? null}, ${dto.localReferenceName ?? null}, ${dto.localReferenceContact ?? null}, ${dto.aboutFaith ?? null}, ${dto.expectations ?? null},
       ${normalizePartnerCaste(dto.partnerCaste)}, ${dto.partnerDenomination ?? null}, ${dto.partnerEducation ?? null}, ${dto.partnerProfession ?? null}, ${dto.education ?? null},
       ${dto.profession ?? null}, ${dto.city ?? null}, ${dto.salary ?? null}, ${dto.company ?? null}, ${dto.workLocation ?? null},
       ${dto.fatherName ?? null}, ${dto.fatherOccupation ?? null}, ${dto.motherName ?? null}, ${dto.motherOccupation ?? null}, ${dto.siblingsDetails ?? null},
       ${dto.submitterDetails ? JSON.stringify(dto.submitterDetails) : null},
       ${dto.mainPhotoUrl ?? null}, 'Pending', now(), false)`;

  return (await getProfile(id))!;
}

export async function setProfileStatus(id: string, status: string, note?: string | null): Promise<boolean> {
  const clearsNote = !(status === "Rejected" || status === "Suspended");
  // Verifying (or re-verifying) restarts the 6-month re-verification clock.
  const verifying = status === "Verified";
  const rows = await sql`
    UPDATE "TblProfiles"
    SET "Status" = ${status},
        "StatusNote" = ${clearsNote ? null : (note ?? null)},
        "LastVerifiedAt" = ${verifying ? sql`now()` : sql`"LastVerifiedAt"`},
        "ReverifyNotifiedAt" = ${verifying ? sql`NULL` : sql`"ReverifyNotifiedAt"`},
        "UpdatedAt" = now()
    WHERE "Id" = ${id} AND "IsDeleted" = false
    RETURNING "Id"`;
  const ok = rows.length > 0;
  // A committed member should still be able to sign in (e.g. to add their success story), so lift a
  // still-pending login account to Active when their profile is marked committed. (A deliberately
  // Disabled account is left as-is.)
  if (ok && status === "Committed") {
    await sql`
      UPDATE "TblMemberAccounts" SET "Status" = 'Active', "UpdatedAt" = now()
      WHERE "MemberId" = (SELECT "OwnerMemberId" FROM "TblProfiles" WHERE "Id" = ${id})
        AND "Status" = 'Pending' AND "IsDeleted" = false`;
  }
  return ok;
}

/** Admin: confirm a live listing is still valid, restarting its 6-month re-verification clock.
 *  Only for Verified/Active listings, and only while the listing still has its (mandatory) photo. */
export async function reverifyProfile(id: string): Promise<{ ok: boolean; status: number; message?: string }> {
  const p = (await sql`SELECT "Status","MainPhotoUrl" FROM "TblProfiles" WHERE "Id" = ${id} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p) return { ok: false, status: 404, message: "Profile not found." };
  if (p.Status !== "Verified" && p.Status !== "Active") {
    return { ok: false, status: 409, message: "Only a verified listing can be re-verified." };
  }
  if (!(await isStoredPhotoUrl(p.MainPhotoUrl as string | null))) {
    return { ok: false, status: 409, message: "This profile has no photo. Ask the member to add a photo before re-verifying." };
  }
  await setProfileStatus(id, "Verified"); // resets "LastVerifiedAt" and clears "ReverifyNotifiedAt"
  return { ok: true, status: 200 };
}

/** Admin: bring back a suspended or committed listing. One that had completed all three approval
 *  levels returns to Verified (it needs its photo); one that was stopped mid-verification goes back
 *  into the queue as Pending at the level it had reached, so the 3-level approval is never skipped.
 *  The re-verification clock is left as it was. */
export async function reactivateProfile(id: string): Promise<{ ok: boolean; status: number; message?: string; newStatus?: string }> {
  const p = (await sql`SELECT "Status","ApprovalLevel","MainPhotoUrl" FROM "TblProfiles" WHERE "Id" = ${id} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p) return { ok: false, status: 404, message: "Profile not found." };
  if (p.Status !== "Suspended" && p.Status !== "Committed") {
    return { ok: false, status: 409, message: "Only a suspended or committed listing can be reactivated." };
  }
  const fullyApproved = Number(p.ApprovalLevel) >= 3;
  if (fullyApproved && !(await isStoredPhotoUrl(p.MainPhotoUrl as string | null))) {
    return { ok: false, status: 409, message: "This profile has no photo. Ask the member to add a photo before reactivating." };
  }
  const next = fullyApproved ? "Verified" : "Pending";
  await sql`UPDATE "TblProfiles" SET "Status" = ${next}, "StatusNote" = NULL, "UpdatedAt" = now() WHERE "Id" = ${id} AND "IsDeleted" = false`;
  return { ok: true, status: 200, newStatus: next };
}

/**
 * Record (or clear) the success testimony (note + video link + marriage date). Blanks store NULL.
 * `status` is the moderation state: a member's submission is "Pending" (hidden until approved) and
 * an admin can set "Published". With no story text/video the status is cleared (nothing to show).
 */
export async function setProfileTestimony(
  id: string,
  testimony: string | null,
  videoUrl?: string | null,
  marriageDate?: string | null,
  status?: string | null,
): Promise<boolean> {
  const text = (testimony ?? "").trim() || null;
  const video = (videoUrl ?? "").trim() || null;
  const married = (marriageDate ?? "").trim() || null;
  const tstatus = text || video ? (status === "Published" ? "Published" : "Pending") : null;
  const rows = await sql`
    UPDATE "TblProfiles"
    SET "Testimony" = ${text}, "TestimonyVideoUrl" = ${video}, "MarriageDate" = ${married},
        "TestimonyStatus" = ${tstatus}, "UpdatedAt" = now()
    WHERE "Id" = ${id} AND "IsDeleted" = false
    RETURNING "Id"`;
  return rows.length > 0;
}

/** Publish or unpublish an existing testimony without changing its content (admin review action). */
export async function setTestimonyPublished(id: string, publish: boolean): Promise<boolean> {
  const rows = await sql`
    UPDATE "TblProfiles" SET "TestimonyStatus" = ${publish ? "Published" : "Pending"}, "UpdatedAt" = now()
    WHERE "Id" = ${id} AND "IsDeleted" = false
      AND ("Testimony" IS NOT NULL OR "TestimonyVideoUrl" IS NOT NULL)
    RETURNING "Id"`;
  return rows.length > 0;
}

/** Committed profiles that have a testimony and/or video - the public success-stories feed. */
export async function listSuccessStories(): Promise<SuccessStory[]> {
  const rows = await sql`
    SELECT "Id","ReferenceId","FullName","City","Congregation","Testimony","TestimonyVideoUrl","MarriageDate","UpdatedAt","CreatedAt"
    FROM "TblProfiles"
    WHERE "IsDeleted" = false AND "Status" = 'Committed' AND "TestimonyStatus" = 'Published'
      AND (COALESCE("Testimony", '') <> '' OR COALESCE("TestimonyVideoUrl", '') <> '')
    ORDER BY COALESCE("MarriageDate", "UpdatedAt", "CreatedAt") DESC`;
  return rows.map((r) => ({
    id: r.Id as string,
    referenceId: r.ReferenceId as string,
    fullName: r.FullName as string,
    city: (r.City as string) ?? null,
    congregation: r.Congregation as string,
    testimony: (r.Testimony as string) ?? null,
    testimonyVideoUrl: (r.TestimonyVideoUrl as string) ?? null,
    marriageDate: r.MarriageDate ? new Date(r.MarriageDate as string).toISOString().slice(0, 10) : null,
    committedAt: new Date((r.UpdatedAt ?? r.CreatedAt) as string).toISOString(),
  }));
}

// ---------- 3-level listing verification ----------
// Roles are ranked; a level requires an approver of at least that rank.
//   L1 (initial check)  -> Office Staff / Moderator and above
//   L2 (presbyter review)-> Parish Presbyter and above
//   L3 (final approval)  -> Diocese Admin / Super Admin
const ROLE_RANK: Record<string, number> = {
  "Office Staff": 1,
  Moderator: 1,
  "Parish Presbyter": 2,
  "Diocese Admin": 3,
  "Super Admin": 3,
};
const LEVEL_MIN_RANK: Record<number, number> = { 1: 1, 2: 2, 3: 3 };
export const LEVEL_LABEL: Record<number, string> = { 1: "Initial check", 2: "Admin review", 3: "Final approval" };

/** Checklist the approver must confirm at each level before approving. */
export const APPROVAL_CHECKLIST: Record<number, string[]> = {
  1: [
    "Membership card matches the parish roster",
    "Name and contact details are complete",
    "Photo (if provided) is appropriate",
  ],
  2: [
    "Faith and denomination details are consistent",
    "No signs of a fake or duplicate profile",
    "Family / parish reference is satisfactory",
  ],
  3: [
    "Levels 1 and 2 have been reviewed",
    "Profile is accurate and complete",
    "Approved for public listing",
  ],
};

export interface ApprovalInfo {
  level: number;
  byName: string | null;
  byRole: string | null;
  remarks: string | null;
  createdAt: string;
}

export async function getProfileApprovals(profileIds: string[]): Promise<Record<string, ApprovalInfo[]>> {
  if (!profileIds.length) return {};
  const rows = await sql`
    SELECT "ProfileId","Level","ApprovedByName","ApprovedByRole","Remarks","CreatedAt"
    FROM "TblProfileApprovals" WHERE "ProfileId" = ANY(${profileIds}) ORDER BY "Level" ASC`;
  const map: Record<string, ApprovalInfo[]> = {};
  for (const r of rows) {
    const pid = r.ProfileId as string;
    (map[pid] ??= []).push({
      level: Number(r.Level),
      byName: (r.ApprovedByName as string) ?? null,
      byRole: (r.ApprovedByRole as string) ?? null,
      remarks: (r.Remarks as string) ?? null,
      createdAt: new Date(r.CreatedAt as string).toISOString(),
    });
  }
  return map;
}

export interface ApprovalLogEntry {
  id: string;
  referenceId: string;
  fullName: string;
  level: number;
  byName: string | null;
  byRole: string | null;
  checklist: string[];
  remarks: string | null;
  createdAt: string;
}

/** Audit log of every level approval - who verified which profile, when, and what they confirmed. */
export async function getApprovalLog(limit = 300): Promise<ApprovalLogEntry[]> {
  const rows = await sql`
    SELECT a."Id", a."Level", a."ApprovedByName", a."ApprovedByRole", a."Checklist", a."Remarks", a."CreatedAt",
           p."ReferenceId", p."FullName"
    FROM "TblProfileApprovals" a
    LEFT JOIN "TblProfiles" p ON p."Id" = a."ProfileId"
    ORDER BY a."CreatedAt" DESC
    LIMIT ${limit}`;
  const parseList = (v: unknown): string[] => {
    try {
      const p = typeof v === "string" ? JSON.parse(v) : v;
      return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  return rows.map((r) => ({
    id: r.Id as string,
    referenceId: (r.ReferenceId as string) ?? "-",
    fullName: (r.FullName as string) ?? "(deleted profile)",
    level: Number(r.Level),
    byName: (r.ApprovedByName as string) ?? null,
    byRole: (r.ApprovedByRole as string) ?? null,
    checklist: parseList(r.Checklist),
    remarks: (r.Remarks as string) ?? null,
    createdAt: new Date(r.CreatedAt as string).toISOString(),
  }));
}

/** Approve one verification level for a profile. Levels must be done in order (1 -> 2 -> 3);
 *  level 3 marks the profile Verified. Regular staff need 3 different approvers; a Super Admin may do all. */
export async function approveProfileLevel(
  profileId: string,
  level: number,
  admin: { id: string; name: string; role: string },
  checklist?: string[],
  remarks?: string,
): Promise<{ ok: boolean; status: number; message?: string }> {
  const required = (await getApprovalChecklist())[level] ?? [];
  const checked = checklist ?? [];
  if (!required.every((item) => checked.includes(item))) {
    return { ok: false, status: 400, message: "Please confirm all checklist items before approving this level." };
  }
  const rows = await sql`SELECT "ApprovalLevel","Status","MainPhotoUrl" FROM "TblProfiles" WHERE "Id" = ${profileId} AND "IsDeleted" = false LIMIT 1`;
  const p = rows[0];
  if (!p) return { ok: false, status: 404, message: "Profile not found." };
  if (p.Status !== "Pending") return { ok: false, status: 409, message: "This profile is not awaiting approval." };
  // The listing photo is mandatory: no level may be approved until the member has added one.
  if (!(await isStoredPhotoUrl(p.MainPhotoUrl as string | null))) {
    return { ok: false, status: 409, message: "This profile has no photo. Ask the member to add a photo before approving." };
  }

  const current = Number(p.ApprovalLevel);
  if (level !== current + 1) return { ok: false, status: 409, message: `This profile needs Level ${current + 1} (${LEVEL_LABEL[current + 1]}) approval next.` };

  // Gate by explicit level assignment (set by a Super Admin) if any exist, else by role rank.
  const roleAllowed = (ROLE_RANK[admin.role] ?? 0) >= (LEVEL_MIN_RANK[level] ?? 99);
  if (!(await canApproveLevel(level, admin.id, admin.role, roleAllowed))) {
    return { ok: false, status: 403, message: `You are not assigned to approve Level ${level} (${LEVEL_LABEL[level]}).` };
  }

  // Each level needs a different approver - Super Admin is exempt so a small team is never blocked.
  if (admin.role !== "Super Admin") {
    const prior = await sql`SELECT 1 FROM "TblProfileApprovals" WHERE "ProfileId" = ${profileId} AND "ApprovedByUserId" = ${admin.id} LIMIT 1`;
    if (prior.length) return { ok: false, status: 409, message: "You already approved a level for this profile - each level needs a different approver." };
  }

  await sql`
    INSERT INTO "TblProfileApprovals" ("Id","ProfileId","Level","ApprovedByUserId","ApprovedByName","ApprovedByRole","Checklist","Remarks","CreatedAt")
    VALUES (${crypto.randomUUID()}, ${profileId}, ${level}, ${admin.id}, ${admin.name}, ${admin.role}, ${JSON.stringify(checked)}, ${remarks?.trim() || null}, now())`;
  await sql`UPDATE "TblProfiles" SET "ApprovalLevel" = ${level}, "UpdatedAt" = now() WHERE "Id" = ${profileId}`;
  if (level === 3) await setProfileStatus(profileId, "Verified");

  return { ok: true, status: 200 };
}

export interface VerifyQueueItem extends ProfileListItem {
  approvalLevel: number;
  approvals: ApprovalInfo[];
}

/** Pending profiles awaiting the 3-level approval, with their progress. */
export async function getVerifyQueue(): Promise<VerifyQueueItem[]> {
  const rows = await sql`
    SELECT ${LIST_COLS}, "ApprovalLevel", "MembershipNo", "Mobile", "Mobile2", "Email", "PresbyterName", "PresbyterContact", "RefereeName", "RefereeContact", "LocalReferenceName", "LocalReferenceContact", "Expectations", "PartnerCaste", "PartnerDenomination", "PartnerEducation", "PartnerProfession", "MarriageDate", "SubmitterDetails" FROM "TblProfiles"
    WHERE "IsDeleted" = false AND "Status" = 'Pending'
    ORDER BY "CreatedAt" ASC`;
  const ids = rows.map((r) => r.Id as string);
  const approvals = await getProfileApprovals(ids);
  return rows.map((r) => ({
    ...toListItem(r as Row),
    approvalLevel: Number(r.ApprovalLevel),
    approvals: approvals[r.Id as string] ?? [],
    membershipNo: s(r.MembershipNo),
    mobile: s(r.Mobile),
    mobile2: s(r.Mobile2),
    dateOfBirth: r.DateOfBirth ? new Date(r.DateOfBirth as string).toISOString().slice(0, 10) : null,
    marriageDate: r.MarriageDate ? new Date(r.MarriageDate as string).toISOString().slice(0, 10) : null,
    email: s(r.Email),
    presbyterName: s(r.PresbyterName),
    presbyterContact: s(r.PresbyterContact),
    refereeName: s(r.RefereeName),
    refereeContact: s(r.RefereeContact),
    localReferenceName: s(r.LocalReferenceName),
    localReferenceContact: s(r.LocalReferenceContact),
    expectations: s(r.Expectations),
    partnerCaste: normalizePartnerCaste(s(r.PartnerCaste)),
    partnerDenomination: s(r.PartnerDenomination),
    partnerEducation: s(r.PartnerEducation),
    partnerProfession: s(r.PartnerProfession),
    submitterDetails: parseSubmitter(r.SubmitterDetails),
  }));
}

// ---------- profile reports ----------
export interface ReportRow {
  id: string;
  profileId: string;
  profileName: string;
  profileReferenceId: string;
  profileStatus: string | null;
  reporterName: string | null;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
}

export async function createReport(input: {
  profileId: string; reporterMemberId?: string | null; reporterName?: string | null; reason: string; details?: string | null;
}): Promise<boolean> {
  const exists = await sql`SELECT 1 FROM "TblProfiles" WHERE "Id" = ${input.profileId} AND "IsDeleted" = false LIMIT 1`;
  if (!exists.length) return false;
  await sql`
    INSERT INTO "TblReports" ("Id","ProfileId","ReporterMemberId","ReporterName","Reason","Details","Status","CreatedAt","IsDeleted")
    VALUES (${crypto.randomUUID()}, ${input.profileId}, ${input.reporterMemberId ?? null}, ${input.reporterName ?? null},
            ${input.reason}, ${input.details ?? null}, 'Open', now(), false)`;
  return true;
}

export async function listReports(): Promise<ReportRow[]> {
  const rows = await sql`
    SELECT r."Id", r."ProfileId", p."FullName", p."ReferenceId", p."Status" AS "ProfileStatus",
           r."ReporterName", r."Reason", r."Details", r."Status", r."CreatedAt"
    FROM "TblReports" r
    LEFT JOIN "TblProfiles" p ON p."Id" = r."ProfileId"
    WHERE r."IsDeleted" = false
    ORDER BY (r."Status" = 'Open') DESC, r."CreatedAt" DESC`;
  return rows.map((r) => ({
    id: r.Id as string,
    profileId: r.ProfileId as string,
    profileName: (r.FullName as string) ?? "(deleted profile)",
    profileReferenceId: (r.ReferenceId as string) ?? "-",
    profileStatus: (r.ProfileStatus as string) ?? null,
    reporterName: (r.ReporterName as string) ?? null,
    reason: r.Reason as string,
    details: (r.Details as string) ?? null,
    status: r.Status as string,
    createdAt: new Date(r.CreatedAt as string).toISOString(),
  }));
}

/** Resolve a report: 'dismiss' closes it; 'suspend' suspends the reported profile and marks the report actioned. */
export async function resolveReport(id: string, action: "dismiss" | "suspend"): Promise<boolean> {
  const rows = await sql`SELECT "ProfileId" FROM "TblReports" WHERE "Id" = ${id} AND "IsDeleted" = false LIMIT 1`;
  if (!rows.length) return false;
  if (action === "suspend") {
    await setProfileStatus(rows[0].ProfileId as string, "Suspended", "Suspended following a member report.");
    await sql`UPDATE "TblReports" SET "Status" = 'ActionTaken' WHERE "Id" = ${id}`;
  } else {
    await sql`UPDATE "TblReports" SET "Status" = 'Dismissed' WHERE "Id" = ${id}`;
  }
  return true;
}

/** The owner of a profile updates (or removes) its photo. Only succeeds if the member owns it. */
/** True when `url` points at a photo actually stored in TblPhotos (uploads return "/api/photos/<id>").
 *  The listing photo is mandatory for members, so creation and owner edits must carry one of these. */
export async function isStoredPhotoUrl(url: string | null | undefined): Promise<boolean> {
  const m = /^\/api\/photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec((url ?? "").trim());
  if (!m) return false;
  const rows = await sql`SELECT 1 FROM "TblPhotos" WHERE "Id" = ${m[1]} LIMIT 1`;
  return rows.length > 0;
}

export async function updateProfilePhoto(profileId: string, ownerMemberId: string, url: string | null): Promise<boolean> {
  const rows = await sql`
    UPDATE "TblProfiles" SET "MainPhotoUrl" = ${url}, "UpdatedAt" = now()
    WHERE "Id" = ${profileId} AND "OwnerMemberId" = ${ownerMemberId} AND "IsDeleted" = false
    RETURNING "Id"`;
  return rows.length > 0;
}

/** The owner's own listing, with the contact number, presbyter details and date of birth they may edit. */
export async function getOwnProfile(profileId: string, ownerMemberId: string): Promise<OwnProfileDetail | null> {
  const rows = await sql`
    SELECT ${DETAIL_COLS} FROM "TblProfiles"
    WHERE "Id" = ${profileId} AND "OwnerMemberId" = ${ownerMemberId} AND "IsDeleted" = false
    LIMIT 1`;
  if (!rows.length) return null;
  const r = rows[0] as Row;
  const dob = r.DateOfBirth ? new Date(r.DateOfBirth as string).toISOString().slice(0, 10) : null;
  return { ...toDetail(r), dateOfBirth: dob };
}

/** Let the owner update their listing. Changing a key detail (name, date of birth, gender, mobile
 *  numbers, email, presbyter contact) sends it back through the 3-level verification, since the approvals were given for the
 *  old values; other edits keep the approvals already given. A rejected listing always goes back
 *  for review when edited (the edit is the member's fix). Suspended/committed/verified listings
 *  cannot be self-edited. */
export async function updateProfile(
  profileId: string,
  ownerMemberId: string,
  dto: UpdateProfileInput,
): Promise<{ ok: boolean; status: number; message?: string; profile?: ProfileDetail; verificationReset?: boolean; keyChanges?: string[] }> {
  const cur = (await sql`
    SELECT "Status", "FullName", "DateOfBirth"::text AS "DobText", "Gender", "Mobile", "Mobile2", "Email", "PresbyterContact" FROM "TblProfiles"
    WHERE "Id" = ${profileId} AND "OwnerMemberId" = ${ownerMemberId} AND "IsDeleted" = false
    LIMIT 1`)[0];
  if (!cur) return { ok: false, status: 403, message: "You can only edit your own profile." };
  if (cur.Status === "Suspended")
    return { ok: false, status: 409, message: "This profile is suspended. Please contact the parish office to update it." };
  if (cur.Status === "Committed")
    return { ok: false, status: 409, message: "This profile is marked as committed and can no longer be edited." };
  // Once the parish has verified a profile it is locked to the owner; only staff can amend it.
  if (cur.Status === "Verified" || cur.Status === "Active")
    return { ok: false, status: 409, message: "This profile has been verified by the parish and can no longer be edited. Please contact the parish office to make changes." };

  const keyChanges = verificationKeyChanges(
    { fullName: cur.FullName as string, dateOfBirth: cur.DobText as string | null, gender: cur.Gender as string, mobile: cur.Mobile as string | null, mobile2: cur.Mobile2 as string | null, email: cur.Email as string | null, presbyterContact: cur.PresbyterContact as string | null },
    { fullName: dto.fullName, dateOfBirth: dto.dateOfBirth, gender: dto.gender, mobile: dto.mobile, mobile2: dto.mobile2, email: dto.email, presbyterContact: dto.presbyterContact },
  );
  const reset = keyChanges.length > 0 || cur.Status !== "Pending";

  await sql`
    UPDATE "TblProfiles" SET
      "CreatedFor" = ${dto.createdFor ?? "Self"},
      "LookingFor" = ${dto.lookingFor ?? "Bride"},
      "Mobile" = ${dto.mobile ?? ""},
      "Mobile2" = ${dto.mobile2 ?? null},
      "SubmitterDetails" = ${dto.submitterDetails ? JSON.stringify(dto.submitterDetails) : null},
      "Email" = ${dto.email ?? null},
      "FullName" = ${dto.fullName},
      "Gender" = ${dto.gender},
      "DateOfBirth" = ${dto.dateOfBirth ?? null},
      "Height" = ${dto.height ?? null},
      "MaritalStatus" = ${dto.maritalStatus ?? "Never married"},
      "MotherTongue" = ${dto.motherTongue ?? "Tamil"},
      "Caste" = ${ownCasteValue(dto.caste)},
      "CasteHidden" = ${casteHiddenValue(dto)},
      "NativePlace" = ${dto.nativePlace ?? null},
      "Denomination" = ${dto.denomination ?? "CSI"},
      "HomeParish" = ${dto.homeParish ?? ""},
      "Congregation" = ${dto.congregation ?? "Dubai"},
      "PresbyterName" = ${dto.presbyterName ?? null},
      "PresbyterContact" = ${dto.presbyterContact ?? null},
      "RefereeName" = ${dto.refereeName ?? null},
      "RefereeContact" = ${dto.refereeContact ?? null},
      "LocalReferenceName" = ${dto.localReferenceName ?? null},
      "LocalReferenceContact" = ${dto.localReferenceContact ?? null},
      "AboutFaith" = ${dto.aboutFaith ?? null},
      "Expectations" = ${dto.expectations ?? null},
      "PartnerCaste" = ${normalizePartnerCaste(dto.partnerCaste)},
      "PartnerDenomination" = ${dto.partnerDenomination ?? null},
      "PartnerEducation" = ${dto.partnerEducation ?? null},
      "PartnerProfession" = ${dto.partnerProfession ?? null},
      "Education" = ${dto.education ?? null},
      "Profession" = ${dto.profession ?? null},
      "City" = ${dto.city ?? null},
      "Salary" = ${dto.salary ?? null},
      "Company" = ${dto.company ?? null},
      "WorkLocation" = ${dto.workLocation ?? null},
      "FatherName" = ${dto.fatherName ?? null},
      "FatherOccupation" = ${dto.fatherOccupation ?? null},
      "MotherName" = ${dto.motherName ?? null},
      "MotherOccupation" = ${dto.motherOccupation ?? null},
      "SiblingsDetails" = ${dto.siblingsDetails ?? null},
      "MainPhotoUrl" = ${dto.mainPhotoUrl ?? null},
      "Status" = ${reset ? sql`'Pending'` : sql`"Status"`},
      "ApprovalLevel" = ${reset ? sql`0` : sql`"ApprovalLevel"`},
      "StatusNote" = ${reset ? sql`NULL` : sql`"StatusNote"`},
      "UpdatedAt" = now()
    WHERE "Id" = ${profileId} AND "OwnerMemberId" = ${ownerMemberId} AND "IsDeleted" = false`;
  if (reset) {
    // Clear prior level approvals so the re-verification restarts cleanly (each level needs a fresh sign-off).
    await sql`DELETE FROM "TblProfileApprovals" WHERE "ProfileId" = ${profileId}`;
  }

  const profile = await getProfile(profileId);
  return { ok: true, status: 200, profile: profile ?? undefined, verificationReset: reset, keyChanges };
}

/** Load any profile for admin editing (includes DOB; no ownership check). */
export async function adminGetProfileForEdit(profileId: string): Promise<OwnProfileDetail | null> {
  const rows = await sql`
    SELECT ${DETAIL_COLS} FROM "TblProfiles"
    WHERE "Id" = ${profileId} AND "IsDeleted" = false
    LIMIT 1`;
  if (!rows.length) return null;
  const r = rows[0] as Row;
  const dob = r.DateOfBirth ? new Date(r.DateOfBirth as string).toISOString().slice(0, 10) : null;
  return { ...toDetail(r), dateOfBirth: dob };
}

/** Admin edit of any profile. Unlike the owner edit, a staff correction keeps the current
 *  verification status (it does not push the listing back into the queue). */
export async function adminUpdateProfile(
  profileId: string,
  dto: UpdateProfileInput,
): Promise<ProfileDetail | null> {
  const rows = await sql`
    UPDATE "TblProfiles" SET
      "CreatedFor" = ${dto.createdFor ?? "Self"},
      "LookingFor" = ${dto.lookingFor ?? "Bride"},
      "Mobile" = ${dto.mobile ?? ""},
      "Mobile2" = ${dto.mobile2 ?? null},
      "SubmitterDetails" = ${dto.submitterDetails ? JSON.stringify(dto.submitterDetails) : null},
      "Email" = ${dto.email ?? null},
      "FullName" = ${dto.fullName},
      "Gender" = ${dto.gender},
      "DateOfBirth" = ${dto.dateOfBirth ?? null},
      "Height" = ${dto.height ?? null},
      "MaritalStatus" = ${dto.maritalStatus ?? "Never married"},
      "MotherTongue" = ${dto.motherTongue ?? "Tamil"},
      "Caste" = ${ownCasteValue(dto.caste)},
      "CasteHidden" = ${casteHiddenValue(dto)},
      "NativePlace" = ${dto.nativePlace ?? null},
      "Denomination" = ${dto.denomination ?? "CSI"},
      "HomeParish" = ${dto.homeParish ?? ""},
      "Congregation" = ${dto.congregation ?? "Dubai"},
      "PresbyterName" = ${dto.presbyterName ?? null},
      "PresbyterContact" = ${dto.presbyterContact ?? null},
      "RefereeName" = ${dto.refereeName ?? null},
      "RefereeContact" = ${dto.refereeContact ?? null},
      "LocalReferenceName" = ${dto.localReferenceName ?? null},
      "LocalReferenceContact" = ${dto.localReferenceContact ?? null},
      "AboutFaith" = ${dto.aboutFaith ?? null},
      "Expectations" = ${dto.expectations ?? null},
      "PartnerCaste" = ${normalizePartnerCaste(dto.partnerCaste)},
      "PartnerDenomination" = ${dto.partnerDenomination ?? null},
      "PartnerEducation" = ${dto.partnerEducation ?? null},
      "PartnerProfession" = ${dto.partnerProfession ?? null},
      "Education" = ${dto.education ?? null},
      "Profession" = ${dto.profession ?? null},
      "City" = ${dto.city ?? null},
      "Salary" = ${dto.salary ?? null},
      "Company" = ${dto.company ?? null},
      "WorkLocation" = ${dto.workLocation ?? null},
      "FatherName" = ${dto.fatherName ?? null},
      "FatherOccupation" = ${dto.fatherOccupation ?? null},
      "MotherName" = ${dto.motherName ?? null},
      "MotherOccupation" = ${dto.motherOccupation ?? null},
      "SiblingsDetails" = ${dto.siblingsDetails ?? null},
      "MainPhotoUrl" = ${dto.mainPhotoUrl ?? null},
      "UpdatedAt" = now()
    WHERE "Id" = ${profileId} AND "IsDeleted" = false
    RETURNING "Id"`;
  if (!rows.length) return null;
  return (await getProfile(profileId)) ?? null;
}

// ---------- periodic re-verification ----------
export interface ReverifyDue {
  id: string;
  referenceId: string;
  fullName: string;
  congregation: string;
  lastVerifiedAt: string;
}

/** Live profiles verified more than 6 months ago that have not been re-notified in the last 30 days. */
export async function findProfilesDueForReverify(): Promise<ReverifyDue[]> {
  const rows = await sql`
    SELECT "Id","ReferenceId","FullName","Congregation","LastVerifiedAt"
    FROM "TblProfiles"
    WHERE "IsDeleted" = false
      AND "Status" IN ('Verified','Active')
      AND "LastVerifiedAt" IS NOT NULL
      AND "LastVerifiedAt" < now() - interval '6 months'
      AND ("ReverifyNotifiedAt" IS NULL OR "ReverifyNotifiedAt" < now() - interval '30 days')
    ORDER BY "LastVerifiedAt" ASC`;
  return rows.map((r) => ({
    id: r.Id as string,
    referenceId: r.ReferenceId as string,
    fullName: r.FullName as string,
    congregation: (r.Congregation as string) ?? "",
    lastVerifiedAt: new Date(r.LastVerifiedAt as string).toISOString(),
  }));
}

export async function markReverifyNotified(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await sql`UPDATE "TblProfiles" SET "ReverifyNotifiedAt" = now() WHERE "Id" = ANY(${ids})`;
}

// ---------- members / membership validation ----------
export async function validateMembership(membershipNo: string): Promise<MemberValidation> {
  const card = (membershipNo ?? "").trim();
  if (!card) return { valid: false, memberId: null, name: null, congregation: null, message: "Please enter your membership card number." };

  // AGM roster first, then the sample members.
  const agm = await sql`SELECT "Id","Name","Congregation","IsActive" FROM "TblAGMMembers" WHERE "MembershipNo" = ${card} AND "IsDeleted" = false LIMIT 1`;
  const row = agm[0] ?? (await sql`SELECT "Id","Name","Congregation","IsActive" FROM "TblMembers" WHERE "MembershipNo" = ${card} AND "IsDeleted" = false LIMIT 1`)[0];

  if (!row) return { valid: false, memberId: null, name: null, congregation: null, message: "Membership number not found. Please contact the parish office." };
  if (!row.IsActive) return { valid: false, memberId: null, name: null, congregation: null, message: "This membership is inactive. Please contact the parish office." };

  return { valid: true, memberId: row.Id as string, name: row.Name as string, congregation: row.Congregation as string, message: null };
}

async function findMemberById(id: string): Promise<{ name: string; congregation: string } | null> {
  const m = (await sql`SELECT "Name","Congregation" FROM "TblMembers" WHERE "Id" = ${id} AND "IsDeleted" = false LIMIT 1`)[0]
    ?? (await sql`SELECT "Name","Congregation" FROM "TblAGMMembers" WHERE "Id" = ${id} AND "IsDeleted" = false LIMIT 1`)[0];
  if (m) return { name: m.Name as string, congregation: m.Congregation as string };
  // Guests (email-OTP accounts) are not in the parish roster - fall back to their member account
  // so they can request contact and express interest just like parish members.
  const a = (await sql`SELECT "Name" FROM "TblMemberAccounts" WHERE "MemberId" = ${id} AND "IsDeleted" = false LIMIT 1`)[0];
  return a ? { name: a.Name as string, congregation: "" } : null;
}

/** Best email to reach a profile's owner: the profile's own contact email, else the owner
 *  account's email (guests always have one from the email-OTP sign-up). Null if none on file. */
export async function getProfileOwnerEmail(profileId: string): Promise<string | null> {
  const p = (await sql`SELECT "Email","OwnerMemberId" FROM "TblProfiles" WHERE "Id" = ${profileId} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p) return null;
  if (p.Email) return p.Email as string;
  if (p.OwnerMemberId) {
    const a = (await sql`SELECT "Email" FROM "TblMemberAccounts" WHERE "MemberId" = ${p.OwnerMemberId} AND "IsDeleted" = false AND "Email" IS NOT NULL LIMIT 1`)[0];
    if (a) return a.Email as string;
  }
  return null;
}

/** The signed-in member's own name and contact number (from their account + their listing),
 *  used to pre-fill "Express Interest" so they never re-enter details already on file. */
export async function getMemberSelf(memberId: string): Promise<{ name: string | null; mobile: string | null }> {
  const p = (await sql`SELECT "Mobile" FROM "TblProfiles" WHERE "OwnerMemberId" = ${memberId} AND "IsDeleted" = false ORDER BY "CreatedAt" DESC LIMIT 1`)[0];
  const a = (await sql`SELECT "Name" FROM "TblMemberAccounts" WHERE "MemberId" = ${memberId} AND "IsDeleted" = false LIMIT 1`)[0];
  return { name: a ? (a.Name as string) : null, mobile: p ? ((p.Mobile as string) ?? null) : null };
}

/** Resolve an active member account from a session's memberId. Returns null if the account is
 *  missing, deleted or no longer Active - so a signed cookie for a disabled account grants nothing. */
export async function getMemberSessionInfo(
  memberId: string,
): Promise<{ memberId: string; name: string; membershipNo: string; username?: string } | null> {
  const r = (await sql`
    SELECT "MemberId","Name","MembershipNo","Username"
    FROM "TblMemberAccounts"
    WHERE "MemberId" = ${memberId} AND "IsDeleted" = false AND "Status" = 'Active' LIMIT 1`)[0];
  if (!r) return null;
  return {
    memberId: r.MemberId as string,
    name: r.Name as string,
    membershipNo: (r.MembershipNo as string) ?? "",
    username: (r.Username as string) ?? undefined,
  };
}

/** True once the member owns at least one (non-deleted) listing. Gates browsing others. */
export async function memberHasProfile(memberId: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM "TblProfiles" WHERE "OwnerMemberId" = ${memberId} AND "IsDeleted" = false LIMIT 1`;
  return rows.length > 0;
}

/** True when the member owns an approved (Verified/Active) listing. This is the server-side gate
 *  for viewing OTHER members' profiles - it mirrors the client MemberGate's requireProfile rule. */
export async function memberHasApprovedProfile(memberId: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM "TblProfiles"
    WHERE "OwnerMemberId" = ${memberId} AND "IsDeleted" = false AND "Status" IN ('Verified', 'Active') LIMIT 1`;
  return rows.length > 0;
}

/** The member's own listing (most recent), used to link them to "My profile". Null if none. */
export async function getMemberOwnProfileBrief(
  memberId: string,
): Promise<{ id: string; referenceId: string; status: string; gender: string } | null> {
  const p = (await sql`
    SELECT "Id", "ReferenceId", "Status", "Gender" FROM "TblProfiles"
    WHERE "OwnerMemberId" = ${memberId} AND "IsDeleted" = false
    ORDER BY "CreatedAt" DESC LIMIT 1`)[0];
  return p ? { id: p.Id as string, referenceId: p.ReferenceId as string, status: p.Status as string, gender: p.Gender as string } : null;
}

/** The gender a member may see and contact: the opposite of their own listing's (a groom sees only
 *  brides, a bride only grooms). Null when the member has no listing yet. */
export async function viewableGenderFor(memberId: string): Promise<"Male" | "Female" | null> {
  const own = await getMemberOwnProfileBrief(memberId);
  return own?.gender === "Male" ? "Female" : own?.gender === "Female" ? "Male" : null;
}

/** True unless the listing is the member's own gender (which they may not see or contact). */
async function isViewableGender(memberId: string, profileGender: unknown): Promise<boolean> {
  const g = await viewableGenderFor(memberId);
  return !g || profileGender === g;
}

// ---------- shortlist ----------
export async function getShortlist(memberId: string): Promise<ProfileListItem[]> {
  const rows = await sql`
    SELECT p."Id", p."ReferenceId", p."FullName", p."Gender", p."DateOfBirth", p."Height",
           p."Denomination", p."Congregation", p."Education", p."Profession", p."City", p."MainPhotoUrl", p."Status"
    FROM "TblProfiles" p
    JOIN "TblShortlists" sl ON sl."ProfileId" = p."Id"
    WHERE sl."MemberId" = ${memberId} AND sl."IsDeleted" = false AND p."IsDeleted" = false
    ORDER BY sl."CreatedAt" DESC`;
  return rows.map((r) => toListItem(r as Row));
}

/** Returns false when there is no such listing, or it is one the member may not see (own gender). */
export async function addShortlist(memberId: string, profileId: string): Promise<boolean> {
  const p = (await sql`SELECT "Gender" FROM "TblProfiles" WHERE "Id" = ${profileId} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p || !(await isViewableGender(memberId, p.Gender))) return false;
  const exists = await sql`SELECT 1 FROM "TblShortlists" WHERE "MemberId" = ${memberId} AND "ProfileId" = ${profileId} AND "IsDeleted" = false LIMIT 1`;
  if (exists.length) return true;
  // A legacy soft-deleted row still holds the unique (member, profile) slot: revive it instead.
  await sql`
    INSERT INTO "TblShortlists" ("Id","MemberId","ProfileId","CreatedAt","IsDeleted") VALUES (${crypto.randomUUID()}, ${memberId}, ${profileId}, now(), false)
    ON CONFLICT ("MemberId","ProfileId") DO UPDATE SET "IsDeleted" = false, "CreatedAt" = now()`;
  return true;
}

export async function removeShortlist(memberId: string, profileId: string): Promise<boolean> {
  const rows = await sql`DELETE FROM "TblShortlists" WHERE "MemberId" = ${memberId} AND "ProfileId" = ${profileId} RETURNING "Id"`;
  return rows.length > 0;
}

// ---------- contact requests ----------
function toContactRequest(r: Row): ContactRequest {
  return {
    id: r.Id as string,
    profileId: r.ProfileId as string,
    profileName: r.ProfileName as string,
    profileReferenceId: r.ProfileReferenceId as string,
    requesterMemberId: r.RequesterMemberId as string,
    requesterName: r.RequesterName as string,
    requesterCongregation: s(r.RequesterCongregation),
    requestType: ((r.RequestType as RequestType) ?? "Contact"),
    status: r.Status as ContactRequest["status"],
    createdAt: new Date(r.CreatedAt as string).toISOString(),
    updatedAt: new Date((r.UpdatedAt as string) ?? (r.CreatedAt as string)).toISOString(),
  };
}

/** Create a request to reveal a profile's contact number OR photo (independent approvals). */
export async function requestContact(profileId: string, requesterMemberId: string, type: RequestType = "Contact"): Promise<ContactRequest> {
  const p = (await sql`SELECT "Id","FullName","ReferenceId","OwnerMemberId","Gender" FROM "TblProfiles" WHERE "Id" = ${profileId} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p) throw Object.assign(new Error("Profile not found."), { status: 404 });
  if (!p.OwnerMemberId) throw Object.assign(new Error("This profile is not yet linked to a member account, so it cannot be requested."), { status: 400 });
  if (p.OwnerMemberId === requesterMemberId) throw Object.assign(new Error("This is your own profile."), { status: 400 });
  if (!(await isViewableGender(requesterMemberId, p.Gender))) throw Object.assign(new Error("Profile not found."), { status: 404 });

  const existing = (await sql`SELECT * FROM "TblContactRequests" WHERE "RequesterMemberId" = ${requesterMemberId} AND "ProfileId" = ${profileId} AND "RequestType" = ${type} AND "IsDeleted" = false LIMIT 1`)[0];
  if (existing) return toContactRequest(existing as Row);

  const requester = await findMemberById(requesterMemberId);
  if (!requester) throw Object.assign(new Error("Requesting member not found."), { status: 400 });

  // The unique index on (requester, profile, type) also covers withdrawn (soft-deleted) rows, so
  // asking again after revoking re-opens that row as a fresh pending request instead of inserting.
  const id = crypto.randomUUID();
  const inserted = await sql`
    INSERT INTO "TblContactRequests"
      ("Id","ProfileId","OwnerMemberId","RequesterMemberId","RequesterName","RequesterCongregation","ProfileName","ProfileReferenceId","RequestType","Status","CreatedAt","IsDeleted")
    VALUES
      (${id}, ${profileId}, ${p.OwnerMemberId as string}, ${requesterMemberId}, ${requester.name}, ${requester.congregation}, ${p.FullName as string}, ${p.ReferenceId as string}, ${type}, 'Pending', now(), false)
    ON CONFLICT ("RequesterMemberId","ProfileId","RequestType") DO UPDATE SET
      "OwnerMemberId" = EXCLUDED."OwnerMemberId",
      "RequesterName" = EXCLUDED."RequesterName",
      "RequesterCongregation" = EXCLUDED."RequesterCongregation",
      "ProfileName" = EXCLUDED."ProfileName",
      "ProfileReferenceId" = EXCLUDED."ProfileReferenceId",
      "Status" = 'Pending',
      "CreatedAt" = now(),
      "UpdatedAt" = now(),
      "IsDeleted" = false
    WHERE "TblContactRequests"."IsDeleted" = true
    RETURNING *`;
  if (inserted[0]) return toContactRequest(inserted[0] as Row);
  // A live request appeared in the meantime (e.g. a double tap): return that one.
  const live = (await sql`SELECT * FROM "TblContactRequests" WHERE "RequesterMemberId" = ${requesterMemberId} AND "ProfileId" = ${profileId} AND "RequestType" = ${type} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!live) throw new Error("Could not record the request.");
  return toContactRequest(live as Row);
}

export async function getContactReveal(profileId: string, viewerMemberId: string): Promise<ContactReveal> {
  const p = (await sql`SELECT "Mobile","Mobile2","MainPhotoUrl","OwnerMemberId" FROM "TblProfiles" WHERE "Id" = ${profileId} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p) return { isOwner: false, mobile: null, mobile2: null, mobileStatus: null, photoUrl: null, photoStatus: null };
  const photo = (p.MainPhotoUrl as string) ?? null;
  const mobile = (p.Mobile as string) ?? null;
  const mobile2 = (p.Mobile2 as string) ?? null;
  // The owner always sees both.
  if (p.OwnerMemberId && p.OwnerMemberId === viewerMemberId) {
    return { isOwner: true, mobile, mobile2, mobileStatus: "Approved", photoUrl: photo, photoStatus: "Approved" };
  }
  // Otherwise the contact number and photo are gated by their own separate requests.
  const reqs = await sql`SELECT "RequestType","Status" FROM "TblContactRequests" WHERE "RequesterMemberId" = ${viewerMemberId} AND "ProfileId" = ${profileId} AND "IsDeleted" = false`;
  const statusFor = (type: RequestType): ContactRequestStatus | null => {
    const r = reqs.find((x) => (x.RequestType as string) === type);
    return r ? (r.Status as ContactRequestStatus) : null;
  };
  const mobileStatus = statusFor("Contact");
  const photoStatus = statusFor("Photo");
  return {
    isOwner: false,
    mobile: mobileStatus === "Approved" ? mobile : null,
    mobile2: mobileStatus === "Approved" ? mobile2 : null,
    mobileStatus,
    photoUrl: photoStatus === "Approved" ? photo : null,
    photoStatus,
  };
}

export async function listIncomingContactRequests(ownerMemberId: string): Promise<ContactRequest[]> {
  // Show the requester's own PROFILE name (who the profile is for), not their account/creator name.
  // Requests the requester withdrew in the last 30 days (stored as Cancelled + IsDeleted) are listed
  // too, as "Withdrawn", so the family is not puzzled by an email about a request that vanished.
  const rows = await sql`
    SELECT c.*, rp."FullName" AS "RequesterProfileName", rp."Congregation" AS "RequesterProfileCongregation"
    FROM "TblContactRequests" c
    LEFT JOIN LATERAL (
      SELECT "FullName", "Congregation" FROM "TblProfiles"
      WHERE "OwnerMemberId" = c."RequesterMemberId" AND "IsDeleted" = false
      ORDER BY "CreatedAt" DESC LIMIT 1
    ) rp ON true
    WHERE c."OwnerMemberId" = ${ownerMemberId}
      AND (c."IsDeleted" = false OR (c."Status" = 'Cancelled' AND c."UpdatedAt" > now() - interval '30 days'))
    ORDER BY c."CreatedAt" DESC`;
  return rows.map((r) => {
    const base = toContactRequest(r as Row);
    if ((r as Row).Status === "Cancelled") base.status = "Withdrawn";
    const profileName = (r as Row).RequesterProfileName as string | null;
    if (!profileName) return base;
    return {
      ...base,
      requesterName: profileName,
      requesterCongregation: ((r as Row).RequesterProfileCongregation as string) ?? base.requesterCongregation,
    };
  });
}

export async function listOutgoingContactRequests(requesterMemberId: string): Promise<ContactRequest[]> {
  const rows = await sql`SELECT * FROM "TblContactRequests" WHERE "RequesterMemberId" = ${requesterMemberId} AND "IsDeleted" = false ORDER BY "CreatedAt" DESC`;
  return rows.map((r) => toContactRequest(r as Row));
}

export async function setContactRequestStatus(
  id: string,
  ownerMemberId: string,
  status: string,
): Promise<{ ok: boolean; status: number; message?: string }> {
  if (!["Pending", "Approved", "Declined", "Revoked"].includes(status)) {
    return { ok: false, status: 400, message: "Invalid status." };
  }
  // Only an approved request can be revoked. A photo can be revoked straight away; contact-number
  // access only once it has been approved for at least 2 days.
  if (status === "Revoked") {
    const cur = (await sql`
      SELECT "Status", "UpdatedAt", "RequestType" FROM "TblContactRequests"
      WHERE "Id" = ${id} AND "OwnerMemberId" = ${ownerMemberId} AND "IsDeleted" = false LIMIT 1`)[0];
    if (!cur) return { ok: false, status: 404, message: "Request not found." };
    if (cur.Status !== "Approved") return { ok: false, status: 409, message: "Only an approved request can be revoked." };
    const approvedAt = new Date(cur.UpdatedAt as string).getTime();
    if (cur.RequestType !== "Photo" && Date.now() - approvedAt < 2 * 24 * 60 * 60 * 1000) {
      return { ok: false, status: 409, message: "Access can only be revoked 2 days after it was approved." };
    }
  }
  const rows = await sql`
    UPDATE "TblContactRequests" SET "Status" = ${status}, "UpdatedAt" = now()
    WHERE "Id" = ${id} AND "OwnerMemberId" = ${ownerMemberId} AND "IsDeleted" = false
    RETURNING "Id"`;
  return rows.length ? { ok: true, status: 204 } : { ok: false, status: 404, message: "Request not found." };
}

// The sender withdraws their OWN request while it is still pending, i.e. before the profile
// owner has approved or declined it. Soft-deleting it clears it from both inboxes and leaves
// the sender free to ask again later.
export async function cancelOutgoingContactRequest(
  id: string,
  requesterMemberId: string,
): Promise<{ ok: boolean; status: number; message?: string }> {
  const cur = (await sql`
    SELECT "Status" FROM "TblContactRequests"
    WHERE "Id" = ${id} AND "RequesterMemberId" = ${requesterMemberId} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!cur) return { ok: false, status: 404, message: "Request not found." };
  if (cur.Status !== "Pending") {
    return { ok: false, status: 409, message: "Only a request still awaiting a response can be revoked." };
  }
  await sql`
    UPDATE "TblContactRequests"
    SET "Status" = 'Cancelled', "UpdatedAt" = now(), "IsDeleted" = true
    WHERE "Id" = ${id} AND "RequesterMemberId" = ${requesterMemberId} AND "IsDeleted" = false`;
  return { ok: true, status: 204 };
}

// ---------- interests ----------
function toInterest(r: Row): Interest {
  const storedRef = s(r.FromReferenceId);
  return {
    id: r.Id as string,
    toProfileId: r.ToProfileId as string,
    toName: r.ToName as string,
    toReferenceId: r.ToReferenceId as string,
    fromName: r.FromName as string,
    fromMobile: r.FromMobile as string,
    fromProfileId: s(r.FromProfileId) ?? s(r.MatchedProfileId),
    fromReferenceId: storedRef ?? s(r.MatchedReferenceId),
    fromMatchedByMobile: !storedRef && !!s(r.MatchedReferenceId),
    message: s(r.Message),
    status: r.Status as Interest["status"],
    createdAt: new Date(r.CreatedAt as string).toISOString(),
    lastReminderAt: r.LastReminderAt ? new Date(r.LastReminderAt as string).toISOString() : null,
    reminderCount: Number(r.ReminderCount ?? 0),
    reminders: toReminders(r.Reminders),
  };
}

/** The json_agg'd reminder history (see listInterests), newest first. */
function toReminders(v: unknown): InterestReminder[] {
  if (!Array.isArray(v)) return [];
  return v.map((x: { sentAt: string; sentByName: string | null; toEmail: string | null }) => ({
    sentAt: new Date(x.sentAt).toISOString(),
    sentByName: x.sentByName ?? null,
    toEmail: x.toEmail ?? null,
  }));
}

/** The reminder history of one interest, newest first. */
async function getInterestReminders(interestId: string): Promise<InterestReminder[]> {
  const rows = await sql`
    SELECT "SentAt","SentByName","ToEmail" FROM "TblInterestReminders"
    WHERE "InterestId" = ${interestId} ORDER BY "SentAt" DESC`;
  return rows.map((r) => ({
    sentAt: new Date(r.SentAt as string).toISOString(),
    sentByName: s(r.SentByName),
    toEmail: s(r.ToEmail),
  }));
}

/**
 * Record an interest from the signed-in member. Who sent it comes from the session (their member
 * account and their own listing), not from the typed name, so the parish office can always tell
 * which family is enquiring. Sending again to the same listing while the earlier interest is still
 * open returns that interest instead of saving a duplicate.
 */
export async function createInterest(dto: CreateInterestInput, fromMemberId: string): Promise<{ interest: Interest; created: boolean } | null> {
  const p = (await sql`SELECT "Id","FullName","ReferenceId","OwnerMemberId","Gender" FROM "TblProfiles" WHERE "Id" = ${dto.toProfileId} AND "IsDeleted" = false LIMIT 1`)[0];
  if (!p) return null;
  if (p.OwnerMemberId === fromMemberId) {
    throw Object.assign(new Error("This is your own profile."), { status: 400 });
  }
  if (!(await isViewableGender(fromMemberId, p.Gender))) return null; // own gender: treated as not found
  const existing = (await sql`
    SELECT * FROM "TblInterests"
    WHERE "FromMemberId" = ${fromMemberId} AND "ToProfileId" = ${p.Id as string}
      AND "Status" IN ('Awaiting','Accepted') AND "IsDeleted" = false
    ORDER BY "CreatedAt" ASC LIMIT 1`)[0];
  if (existing) return { interest: toInterest(existing as Row), created: false };

  const sender = await getMemberOwnProfileBrief(fromMemberId);
  const inserted = await sql`
    INSERT INTO "TblInterests"
      ("Id","ToProfileId","ToName","ToReferenceId","FromName","FromMobile","FromMemberId","FromProfileId","FromReferenceId","Message","Status","CreatedAt","IsDeleted")
    VALUES
      (${crypto.randomUUID()}, ${p.Id as string}, ${p.FullName as string}, ${p.ReferenceId as string}, ${dto.fromName.trim()}, ${dto.fromMobile.trim()},
       ${fromMemberId}, ${sender?.id ?? null}, ${sender?.referenceId ?? null}, ${dto.message?.trim() || null}, 'Awaiting', now(), false)
    RETURNING *`;
  return { interest: toInterest(inserted[0] as Row), created: true };
}

/** Turn a row describing "the other side's" listing into what a member may see of an interest. */
function toMemberInterest(r: Row, yours: boolean): MemberInterest {
  const live = r.PStatus === "Verified" || r.PStatus === "Active";
  return {
    id: r.Id as string,
    status: r.Status as InterestStatus,
    createdAt: new Date(r.CreatedAt as string).toISOString(),
    profileId: live ? (r.PId as string) : null, // link only to a listing that is live
    referenceId: s(r.PRef),
    name: s(r.PName) ?? (r.FromName as string),
    gender: s(r.PGender),
    age: r.PAge == null ? null : Number(r.PAge),
    profession: s(r.PProfession),
    city: s(r.PCity),
    yourListingName: yours ? s(r.ToName) : null,
    yourListingRef: yours ? s(r.ToRef) : null,
  };
}

/**
 * Interests other families have sent to the member's own listing(s), newest first. View only: the
 * interested bride/groom's public summary, never their phone number or message. Older interests sent
 * before the sender's listing was recorded are matched by mobile, as on the admin page.
 */
export async function listInterestsReceived(memberId: string): Promise<MemberInterest[]> {
  const rows = await sql`
    SELECT i."Id", i."Status", i."CreatedAt", i."FromName",
           t."FullName" AS "ToName", t."ReferenceId" AS "ToRef",
           f."Id" AS "PId", f."ReferenceId" AS "PRef", f."FullName" AS "PName", f."Gender" AS "PGender",
           date_part('year', age(f."DateOfBirth"))::int AS "PAge", f."Profession" AS "PProfession", f."City" AS "PCity", f."Status" AS "PStatus"
    FROM "TblInterests" i
    JOIN "TblProfiles" t ON t."Id" = i."ToProfileId" AND t."OwnerMemberId" = ${memberId} AND t."IsDeleted" = false
    LEFT JOIN LATERAL (
      SELECT p.* FROM "TblProfiles" p
      WHERE p."IsDeleted" = false AND (
        (i."FromProfileId" IS NOT NULL AND p."Id"::text = i."FromProfileId")
        OR (i."FromProfileId" IS NULL AND length(regexp_replace(coalesce(i."FromMobile",''), '[^0-9]', '', 'g')) >= 9
            AND right(regexp_replace(coalesce(p."Mobile",''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(i."FromMobile", '[^0-9]', '', 'g'), 9))
      )
      ORDER BY p."CreatedAt" DESC LIMIT 1
    ) f ON true
    WHERE i."IsDeleted" = false
    ORDER BY i."CreatedAt" DESC`;
  return rows.map((r) => toMemberInterest(r as Row, true));
}

/**
 * The listing's family answers an interest sent to them: Accepted or Declined. Only the owner of the
 * listing the interest was sent to may answer, and only while it is still Awaiting (Pending).
 */
export async function respondToInterest(
  id: string,
  ownerMemberId: string,
  status: string,
): Promise<{ ok: boolean; status: number; message?: string }> {
  if (status !== "Accepted" && status !== "Declined") return { ok: false, status: 400, message: "Choose Accept or Decline." };
  const cur = (await sql`
    SELECT i."Status" FROM "TblInterests" i
    JOIN "TblProfiles" t ON t."Id" = i."ToProfileId" AND t."OwnerMemberId" = ${ownerMemberId} AND t."IsDeleted" = false
    WHERE i."Id" = ${id} AND i."IsDeleted" = false LIMIT 1`)[0];
  if (!cur) return { ok: false, status: 404, message: "Interest not found." };
  if (cur.Status !== "Awaiting") return { ok: false, status: 409, message: "This interest has already been answered." };
  await sql`UPDATE "TblInterests" SET "Status" = ${status}, "UpdatedAt" = now() WHERE "Id" = ${id} AND "Status" = 'Awaiting'`;
  return { ok: true, status: 204 };
}

/** Interests the member has sent, newest first, with the current status. */
export async function listInterestsSent(memberId: string): Promise<MemberInterest[]> {
  const rows = await sql`
    SELECT i."Id", i."Status", i."CreatedAt", i."FromName",
           t."Id" AS "PId", t."ReferenceId" AS "PRef", t."FullName" AS "PName", t."Gender" AS "PGender",
           date_part('year', age(t."DateOfBirth"))::int AS "PAge", t."Profession" AS "PProfession", t."City" AS "PCity", t."Status" AS "PStatus"
    FROM "TblInterests" i
    JOIN "TblProfiles" t ON t."Id" = i."ToProfileId" AND t."IsDeleted" = false
    WHERE i."FromMemberId" = ${memberId} AND i."IsDeleted" = false
    ORDER BY i."CreatedAt" DESC`;
  return rows.map((r) => toMemberInterest(r as Row, false));
}

export async function listInterests(): Promise<Interest[]> {
  // Interests saved before the sender was recorded are matched to a listing by the last 9 digits of
  // the mobile they typed (the form pre-fills it from their own listing), and flagged as matched.
  const rows = await sql`
    SELECT i.*, m."Id" AS "MatchedProfileId", m."ReferenceId" AS "MatchedReferenceId", rem."Reminders"
    FROM "TblInterests" i
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object('sentAt', r."SentAt", 'sentByName', r."SentByName", 'toEmail', r."ToEmail")
                      ORDER BY r."SentAt" DESC) AS "Reminders"
      FROM "TblInterestReminders" r WHERE r."InterestId" = i."Id"
    ) rem ON true
    LEFT JOIN LATERAL (
      SELECT p."Id", p."ReferenceId" FROM "TblProfiles" p
      WHERE i."FromReferenceId" IS NULL AND p."IsDeleted" = false
        AND length(regexp_replace(coalesce(i."FromMobile",''), '[^0-9]', '', 'g')) >= 9
        AND right(regexp_replace(coalesce(p."Mobile",''), '[^0-9]', '', 'g'), 9)
          = right(regexp_replace(i."FromMobile", '[^0-9]', '', 'g'), 9)
      ORDER BY p."CreatedAt" DESC LIMIT 1
    ) m ON true
    WHERE i."IsDeleted" = false
    ORDER BY i."CreatedAt" DESC`;
  return rows.map((r) => toInterest(r as Row));
}

/** Every member's contact-number / photo request, including ones the requester withdrew, for the
 *  parish office's oversight (read-only). */
export async function listAllContactRequests(): Promise<AdminContactRequest[]> {
  const rows = await sql`
    SELECT c.*, rp."Id" AS "RequesterProfileId", rp."ReferenceId" AS "RequesterReferenceId", rp."FullName" AS "RequesterProfileName"
    FROM "TblContactRequests" c
    LEFT JOIN LATERAL (
      SELECT "Id", "ReferenceId", "FullName" FROM "TblProfiles"
      WHERE "OwnerMemberId" = c."RequesterMemberId" AND "IsDeleted" = false
      ORDER BY "CreatedAt" DESC LIMIT 1
    ) rp ON true
    WHERE c."IsDeleted" = false OR c."Status" = 'Cancelled'
    ORDER BY c."CreatedAt" DESC`;
  return rows.map((r) => ({
    id: r.Id as string,
    requestType: ((r.RequestType as RequestType) ?? "Contact"),
    // A request the requester took back is stored as Cancelled (and hidden from members' lists after
    // 30 days); the office always sees it, labelled Withdrawn.
    status: r.Status === "Cancelled" ? "Withdrawn" : (r.Status as string),
    createdAt: new Date(r.CreatedAt as string).toISOString(),
    updatedAt: new Date((r.UpdatedAt as string) ?? (r.CreatedAt as string)).toISOString(),
    profileId: r.ProfileId as string,
    profileName: r.ProfileName as string,
    profileReferenceId: r.ProfileReferenceId as string,
    requesterName: (s(r.RequesterProfileName) ?? (r.RequesterName as string)),
    requesterProfileId: s(r.RequesterProfileId),
    requesterReferenceId: s(r.RequesterReferenceId),
  }));
}

/** A pending interest, for the office's reminder email. Null unless it exists and is still Awaiting. */
export async function getAwaitingInterest(id: string): Promise<Interest | null> {
  const r = (await sql`SELECT * FROM "TblInterests" WHERE "Id" = ${id} AND "IsDeleted" = false AND "Status" = 'Awaiting' LIMIT 1`)[0];
  return r ? toInterest(r as Row) : null;
}

/** Record that a reminder email went out for this interest: a history row (who sent it, to which
 *  address) plus the summary on the interest. Returns the updated summary and full history. */
export async function markInterestReminded(
  id: string,
  sentBy: { id: string; name: string },
  toEmail: string,
): Promise<{ lastReminderAt: string; reminderCount: number; reminders: InterestReminder[] }> {
  await sql`
    INSERT INTO "TblInterestReminders" ("Id","InterestId","SentAt","SentById","SentByName","ToEmail")
    VALUES (${crypto.randomUUID()}, ${id}, now(), ${sentBy.id}, ${sentBy.name}, ${toEmail})`;
  const r = (await sql`
    UPDATE "TblInterests" SET "LastReminderAt" = now(), "ReminderCount" = "ReminderCount" + 1
    WHERE "Id" = ${id} RETURNING "LastReminderAt","ReminderCount"`)[0];
  return {
    lastReminderAt: new Date(r.LastReminderAt as string).toISOString(),
    reminderCount: Number(r.ReminderCount),
    reminders: await getInterestReminders(id),
  };
}

export async function setInterestStatus(id: string, status: string): Promise<boolean> {
  const rows = await sql`UPDATE "TblInterests" SET "Status" = ${status}, "UpdatedAt" = now() WHERE "Id" = ${id} AND "IsDeleted" = false RETURNING "Id"`;
  return rows.length > 0;
}

// ---------- admin users ----------
function toAdminUser(r: Row): AdminUser {
  return {
    id: r.Id as string,
    name: r.Name as string,
    email: r.Email as string,
    role: r.Role as string,
    congregation: r.Congregation as string,
    status: r.Status as AdminUser["status"],
    createdAt: new Date(r.CreatedAt as string).toISOString(),
  };
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const rows = await sql`SELECT * FROM "TblUsers" WHERE "IsDeleted" = false ORDER BY "CreatedAt" DESC`;
  return rows.map((r) => toAdminUser(r as Row));
}

export async function createAdminUser(dto: CreateUserInput): Promise<AdminUser | null> {
  const clash = await sql`SELECT 1 FROM "TblUsers" WHERE lower("Email") = lower(${dto.email}) AND "IsDeleted" = false LIMIT 1`;
  if (clash.length) return null; // conflict
  const inserted = await sql`
    INSERT INTO "TblUsers" ("Id","Name","Email","Role","Congregation","Status","CreatedAt","IsDeleted")
    VALUES (${crypto.randomUUID()}, ${dto.name}, ${dto.email}, ${dto.role}, ${dto.congregation}, 'Invited', now(), false)
    RETURNING *`;
  return toAdminUser(inserted[0] as Row);
}

/** Edit a staff account's name, email, role and congregation. Returns "conflict" if the email is taken by another user. */
export async function updateAdminUser(id: string, dto: CreateUserInput): Promise<AdminUser | null | "conflict"> {
  const clash = await sql`
    SELECT 1 FROM "TblUsers"
    WHERE lower("Email") = lower(${dto.email}) AND "Id" <> ${id} AND "IsDeleted" = false LIMIT 1`;
  if (clash.length) return "conflict";
  const rows = await sql`
    UPDATE "TblUsers" SET
      "Name" = ${dto.name},
      "Email" = ${dto.email},
      "Role" = ${dto.role},
      "Congregation" = ${dto.congregation},
      "UpdatedAt" = now()
    WHERE "Id" = ${id} AND "IsDeleted" = false
    RETURNING *`;
  return rows.length ? toAdminUser(rows[0] as Row) : null;
}

export async function setAdminUserStatus(id: string, status: string): Promise<boolean> {
  const rows = await sql`UPDATE "TblUsers" SET "Status" = ${status}, "UpdatedAt" = now() WHERE "Id" = ${id} AND "IsDeleted" = false RETURNING "Id"`;
  return rows.length > 0;
}
