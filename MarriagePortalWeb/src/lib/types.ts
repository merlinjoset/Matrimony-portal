// Mirrors the .NET API DTOs (CsiMatrimony.Application.Profiles)

export type Gender = "Female" | "Male";
export type ProfileStatus = "Pending" | "Verified" | "Active" | "Committed" | "Suspended" | "Rejected";

export interface ProfileListItem {
  id: string;
  referenceId: string;
  ownerMemberId: string | null; // used client-side to hide the viewer's own listing
  fullName: string;
  gender: Gender;
  age: number | null;
  height: string | null;
  denomination: string;
  congregation: string;
  education: string | null;
  profession: string | null;
  city: string | null;
  mainPhotoUrl: string | null;
  status: ProfileStatus;
  testimonyStatus: string | null; // null | "Pending" | "Published" - moderation of the success story
  createdAt: string;
}

export interface ProfileDetail extends ProfileListItem {
  createdFor: string;
  lookingFor: string;
  membershipNo: string | null; // admin-only; stripped from member-facing payloads
  mobile: string | null; // admin-only; stripped from member-facing payloads
  mobile2: string | null; // second contact number; admin-only; stripped from member-facing payloads
  dateOfBirth: string | null; // full DOB (yyyy-MM-dd); admin-only; stripped from member-facing payloads
  email: string | null;
  maritalStatus: string;
  motherTongue: string;
  caste: string | null;
  casteHidden: boolean; // "Prefer not to disclose": other members do not see the caste
  nativePlace: string | null;
  homeParish: string;
  presbyterName: string | null; // admin-only; stripped from member-facing payloads
  presbyterContact: string | null; // admin-only; stripped from member-facing payloads
  refereeName: string | null; // extra reference for "Other" congregations; admin-only
  refereeContact: string | null; // extra reference for "Other" congregations; admin-only
  localReferenceName: string | null; // local (UAE) reference who can vouch for the family; admin-only
  localReferenceContact: string | null; // admin-only
  aboutFaith: string | null;
  expectations: string | null;
  partnerCaste: string | null; // preferred caste for the partner, or "Caste No Bar"
  partnerDenomination: string | null; // preferred denomination for the partner, or "Any"
  partnerEducation: string | null; // preferred education in a partner
  partnerProfession: string | null; // preferred profession in a partner
  salary: string | null;
  company: string | null;
  workLocation: string | null;
  fatherName: string | null;
  fatherOccupation: string | null;
  motherName: string | null;
  motherOccupation: string | null;
  siblingsDetails: string | null;
  testimony: string | null; // success story recorded for a committed/married profile
  testimonyVideoUrl: string | null; // link to a testimony video (YouTube, Drive, etc.)
  marriageDate: string | null; // yyyy-MM-dd, for the success story
  submitterDetails: SubmitterDetails | null; // consent form when someone submits on behalf; admin-only
  statusNote: string | null;
  approvalLevel: number; // 0-3: how many of the 3 verification levels have been signed off
  createdAt: string;
}

/**
 * "Details of the Person Submitting the Form" - collected (and required) only when a profile is
 * created on behalf of someone else (createdFor != "Self"). Held with the listing as a consent
 * record and shown to admins only.
 */
export interface SubmitterDetails {
  relationship: string;              // Father | Mother | Brother | Sister | Relative | Friend | Other
  relationshipOther: string | null;  // free text when relationship = Other
  name: string;
  mobile: string;                    // mobile / WhatsApp number
  email: string;
  country: string;                   // country of residence
  city: string;                      // city / emirate / state / district
  churchMembership: string;          // church membership details
  preferredContact: string;          // how the bride/groom or submitter prefer to be reached
  declaration: boolean;              // submitting with the bride/groom's knowledge and consent
  consent: boolean;                  // permission to use the profile for matrimonial introductions
  submittedAt: string;               // ISO timestamp the consent was given
}

/** Country dialing codes for the registration contact field. */
export const COUNTRY_CODES = [
  { code: "+971", label: "🇦🇪 +971 UAE" },
  { code: "+91", label: "🇮🇳 +91 India" },
  { code: "+966", label: "🇸🇦 +966 Saudi Arabia" },
  { code: "+974", label: "🇶🇦 +974 Qatar" },
  { code: "+973", label: "🇧🇭 +973 Bahrain" },
  { code: "+968", label: "🇴🇲 +968 Oman" },
  { code: "+965", label: "🇰🇼 +965 Kuwait" },
  { code: "+44", label: "🇬🇧 +44 UK" },
  { code: "+1", label: "🇺🇸 +1 USA / Canada" },
  { code: "+61", label: "🇦🇺 +61 Australia" },
  { code: "+65", label: "🇸🇬 +65 Singapore" },
  { code: "+60", label: "🇲🇾 +60 Malaysia" },
] as const;

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProfileStats {
  total: number;
  pending: number;
  verified: number;
  active: number;
  suspended: number;
  brides: number; // Female profiles
  grooms: number; // Male profiles
}

/** One profile in a Profile Dashboard top list. */
export interface InsightProfile {
  profileId: string;
  fullName: string;
  referenceId: string;
  gender: string | null;
  congregation: string | null;
  status: string | null;
  mainPhotoUrl: string | null;
  count: number; // the number the list is ranked by
  detail: string; // a short breakdown, e.g. "8 photo · 4 contact · 6 approved"
}

/** Admin Profile Dashboard: the most contacted, viewed and expressed-interest profiles. */
export interface ProfileInsights {
  days: number | null; // null = all time
  gender: "Male" | "Female" | null; // null = brides and grooms
  totals: { views: number; viewers: number; requests: number; interests: number };
  viewsTrackedSince: string | null; // first day views were recorded (YYYY-MM-DD), null if none yet
  mostContacted: InsightProfile[];
  mostViewed: InsightProfile[];
  mostInterest: InsightProfile[];
}

export interface MemberValidation {
  valid: boolean;
  memberId: string | null;
  name: string | null;
  congregation: string | null;
  message: string | null;
}

/** Lightweight member session stored on the device after sign-in. */
export interface MemberSession {
  memberId: string;
  name: string;
  membershipNo: string;
  username?: string;
}

/** A published success story (committed profile with a testimony) - shown on the public page. */
export interface SuccessStory {
  id: string;
  referenceId: string;
  fullName: string;
  city: string | null;
  congregation: string;
  testimony: string | null;
  testimonyVideoUrl: string | null;
  marriageDate: string | null;
  committedAt: string;
}

/** A member login account (admin view). */
export interface MemberAccount {
  id: string;
  memberId: string;
  membershipNo: string;
  name: string;
  username: string;
  email: string | null;
  status: string; // Pending | Active | Disabled
  createdAt: string;
  lastLoginIp: string | null;
  lastLoginAt: string | null;
  profileId: string | null;
  profileReferenceId: string | null; // CSInnnn of the member's listing, if any
  profileStatus: string | null;
}

/** Common reasons a member can report a profile. */
export const REPORT_REASONS = [
  "Fake or misleading profile",
  "Inappropriate photo or content",
  "Spam or harassment",
  "Already married / not genuine",
  "Other",
] as const;

/** A profile report (admin view). */
export interface Report {
  id: string;
  profileId: string;
  profileName: string;
  profileReferenceId: string;
  profileStatus: string | null; // the profile's current status
  reporterName: string | null;
  reason: string;
  details: string | null;
  status: string; // Open | Dismissed | ActionTaken
  createdAt: string;
}

/** A member sign-in record (admin login-activity view). */
export interface LoginLog {
  id: string;
  username: string;
  name: string | null;
  ip: string | null;
  userAgent: string | null;
  success: boolean;
  createdAt: string;
}

export interface CreateProfileInput {
  membershipNo: string;
  createdFor: string;
  lookingFor: string;
  mobile: string;
  mobile2?: string | null;
  email?: string | null;
  fullName: string;
  gender: Gender;
  dateOfBirth: string | null; // yyyy-MM-dd
  height?: string | null;
  maritalStatus: string;
  motherTongue: string;
  caste?: string | null;
  casteHidden?: boolean;
  nativePlace?: string | null;
  denomination: string;
  homeParish: string;
  congregation: string;
  presbyterName?: string | null;
  presbyterContact?: string | null;
  refereeName?: string | null;
  refereeContact?: string | null;
  localReferenceName?: string | null;
  localReferenceContact?: string | null;
  aboutFaith?: string | null;
  expectations?: string | null;
  partnerCaste?: string | null;
  partnerDenomination?: string | null;
  partnerEducation?: string | null;
  partnerProfession?: string | null;
  education?: string | null;
  profession?: string | null;
  city?: string | null;
  salary?: string | null;
  company?: string | null;
  workLocation?: string | null;
  fatherName?: string | null;
  fatherOccupation?: string | null;
  motherName?: string | null;
  motherOccupation?: string | null;
  siblingsDetails?: string | null;
  mainPhotoUrl?: string | null;
  /** Consent form, required when createdFor != "Self" (someone submitting on behalf). */
  submitterDetails?: SubmitterDetails | null;
  /** Verified-email token (for non-members registering via email OTP instead of a card). */
  emailToken?: string;
}

/** Fields an owner may change on their own listing. Membership/identity is fixed at creation. */
export type UpdateProfileInput = Omit<CreateProfileInput, "membershipNo" | "emailToken">;

/** The owner's own listing for editing - adds the raw date of birth the public detail hides (it shows age only). */
export type OwnProfileDetail = ProfileDetail;

/** Currencies for the salary field (code stored as a prefix, e.g. "AED 12,000"). */
export const CURRENCIES = ["AED", "INR", "USD", "SAR", "QAR", "BHD", "OMR", "KWD", "GBP", "EUR"] as const;

export const CONGREGATIONS = ["Dubai", "Fujairah", "Ras Al Khaimah", "India", "Other"] as const;
export const DENOMINATIONS = ["CSI", "Pentecostal", "Full Gospel/AG", "Lutheran", "Roman Catholic", "Other Christian"] as const;

// ---- Admin users ----
export type AdminUserStatus = "Invited" | "Active" | "Disabled";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  congregation: string;
  status: AdminUserStatus;
  createdAt: string;
}

export interface CreateUserInput {
  name: string;
  email: string;
  role: string;
  congregation: string;
}

export const ADMIN_ROLES = [
  "Super Admin",
  "Diocese Admin",
  "Parish Presbyter",
  "Moderator",
  "Office Staff",
] as const;

// ---- 3-level listing verification ----
export const LEVEL_LABEL: Record<number, string> = { 1: "Initial check", 2: "Admin review", 3: "Final approval" };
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

export interface CurrentAdmin {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface ApprovalInfo {
  level: number;
  byName: string | null;
  byRole: string | null;
  remarks: string | null;
  createdAt: string;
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

export interface VerifyQueueItem extends ProfileListItem {
  approvalLevel: number;
  approvals: ApprovalInfo[];
  // Admin-only contact details shown to the verifier on hover.
  membershipNo: string | null;
  mobile: string | null;
  mobile2: string | null;
  dateOfBirth: string | null;
  marriageDate: string | null;
  email: string | null;
  presbyterName: string | null;
  presbyterContact: string | null;
  refereeName: string | null;
  refereeContact: string | null;
  localReferenceName: string | null;
  localReferenceContact: string | null;
  expectations: string | null;
  partnerCaste: string | null;
  partnerDenomination: string | null;
  partnerEducation: string | null;
  partnerProfession: string | null;
  submitterDetails: SubmitterDetails | null; // consent form when submitted on behalf of someone else
}

export const ADMIN_CONGREGATIONS = [
  "Dubai (Main)",
  "Fujairah",
  "Ras Al Khaimah",
] as const;

// ---- Interests ----
export type InterestStatus = "Awaiting" | "Accepted" | "Declined";

export interface Interest {
  id: string;
  toProfileId: string;
  toName: string;
  toReferenceId: string;
  fromName: string;
  fromMobile: string;
  /** The sender's own listing (from their signed-in account). Older interests are matched by mobile. */
  fromProfileId: string | null;
  fromReferenceId: string | null;
  /** True when the sender's listing was inferred from the mobile number (interests sent before sign-in was recorded). */
  fromMatchedByMobile: boolean;
  message: string | null;
  status: InterestStatus;
  createdAt: string;
  /** When the parish office last emailed the listing's family a reminder about this interest. */
  lastReminderAt: string | null;
  reminderCount: number;
  /** Every reminder sent for this interest, newest first (admin list only; empty elsewhere). */
  reminders: InterestReminder[];
}

/**
 * An Express Interest as a member sees it on their Requests page (view only). "Received" rows describe
 * the interested bride/groom; "sent" rows describe the listing the member was interested in. Never
 * carries the sender's phone number or message - contact details are shared only when both agree.
 */
export interface MemberInterest {
  id: string;
  status: InterestStatus;
  createdAt: string;
  /** The other side's listing; profileId is null when it is not (or no longer) viewable. */
  profileId: string | null;
  referenceId: string | null;
  name: string;
  gender: string | null;
  age: number | null;
  profession: string | null;
  city: string | null;
  /** Received only: which of the member's own listings the interest was for. */
  yourListingName: string | null;
  yourListingRef: string | null;
}

/** One reminder email sent from Admin > Interests. */
export interface InterestReminder {
  sentAt: string;
  sentByName: string | null;
  toEmail: string | null;
}

/** A member's request to see another listing's contact number or photo, as the parish office sees it. */
export interface AdminContactRequest {
  id: string;
  requestType: RequestType;
  status: string;
  createdAt: string;
  updatedAt: string;
  profileId: string;
  profileName: string;
  profileReferenceId: string;
  requesterName: string;
  requesterProfileId: string | null;
  requesterReferenceId: string | null;
}

export interface CreateInterestInput {
  toProfileId: string;
  fromName: string;
  fromMobile: string;
  message?: string | null;
}

// ---- Contact-reveal requests ----
/** "Withdrawn" is display-only: a request the requester took back (stored as Cancelled), shown to the
 *  listing's family for a while so an email they already received still makes sense. */
export type ContactRequestStatus = "Pending" | "Approved" | "Declined" | "Revoked" | "Withdrawn";
/** Contact number and photo are requested and approved independently. */
export type RequestType = "Contact" | "Photo";

export interface ContactRequest {
  id: string;
  profileId: string;
  profileName: string;
  profileReferenceId: string;
  requesterMemberId: string;
  requesterName: string;
  requesterCongregation: string | null;
  requestType: RequestType;
  status: ContactRequestStatus;
  createdAt: string;
  updatedAt: string; // last status change (e.g. when it was approved)
}

/** What the signed-in viewer may see of a profile - the contact number and the photo are
 *  gated by separate requests, so each has its own status and is revealed independently. */
export interface ContactReveal {
  isOwner: boolean;
  mobile: string | null; // set only when owner or the Contact request is approved
  mobile2: string | null; // second number, revealed together with mobile
  mobileStatus: ContactRequestStatus | null; // null = not requested yet
  photoUrl: string | null; // set only when owner or the Photo request is approved
  photoStatus: ContactRequestStatus | null; // null = not requested yet
}
