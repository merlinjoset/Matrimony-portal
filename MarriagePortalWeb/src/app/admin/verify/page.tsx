"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminHeader, Avatar } from "@/components/admin/admin-ui";
import { api } from "@/lib/api";
import { APPROVAL_CHECKLIST, LEVEL_LABEL, type CurrentAdmin, type VerifyQueueItem } from "@/lib/types";
import { isCasteUndisclosed } from "@/lib/caste";

const ROLE_RANK: Record<string, number> = {
  "Office Staff": 1, Moderator: 1, "Parish Presbyter": 2, "Diocese Admin": 3, "Super Admin": 3,
};
const LEVEL_MIN_RANK: Record<number, number> = { 1: 1, 2: 2, 3: 3 };

function LevelPill({ level, done, current, by }: { level: number; done: boolean; current: boolean; by?: string | null }) {
  const cls = done
    ? "bg-brand-green/15 text-brand-green border-brand-green/30"
    : current
    ? "bg-amber-100 text-amber-800 border-amber-300"
    : "bg-muted text-muted-foreground border-border";
  return (
    <div className={`rounded-lg border px-3 py-2 text-[12px] ${cls}`}>
      <div className="font-bold">L{level} · {LEVEL_LABEL[level]}</div>
      <div className="mt-0.5">{done ? `✓ ${by ?? "Approved"}` : current ? "Awaiting" : "Locked"}</div>
    </div>
  );
}

export default function VerifyQueue() {
  const [me, setMe] = useState<CurrentAdmin | null>(null);
  const [rows, setRows] = useState<VerifyQueueItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, string[]>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [reject, setReject] = useState<VerifyQueueItem | null>(null);
  const [reason, setReason] = useState("");
  // Email-the-applicant dialog (used when the phone number is unreachable).
  const [emailFor, setEmailFor] = useState<VerifyQueueItem | null>(null);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  // Checklist is admin-configurable (see /admin/checklists); fall back to the built-in defaults.
  const [checklist, setChecklist] = useState<Record<number, string[]>>(APPROVAL_CHECKLIST);

  const load = useCallback(() => {
    api.getVerifyQueue().then(setRows).catch(() => setRows([]));
  }, []);
  useEffect(() => {
    api.getMe().then(setMe).catch(() => {});
    api.getChecklist().then(setChecklist).catch(() => {});
    load();
  }, [load]);

  function toggle(pid: string, item: string) {
    setChecked((c) => {
      const cur = c[pid] ?? [];
      return { ...c, [pid]: cur.includes(item) ? cur.filter((x) => x !== item) : [...cur, item] };
    });
  }

  async function approve(p: VerifyQueueItem) {
    const level = p.approvalLevel + 1;
    const items = checklist[level] ?? [];
    const done = checked[p.id] ?? [];
    if (!items.every((i) => done.includes(i))) return toast.error("Please confirm all checklist items first.");
    setBusy(p.id);
    try {
      await api.approveProfileLevel(p.id, level, done, remarks[p.id]?.trim() || undefined);
      toast.success(level === 3 ? `Final approval done - ${p.fullName} is now Verified.` : `Level ${level} approved for ${p.fullName}.`);
      setChecked((c) => ({ ...c, [p.id]: [] }));
      setRemarks((r) => ({ ...r, [p.id]: "" }));
      load();
    } catch (e) {
      toast.error(String(e).replace(/^\d+:\s*/, "") || "Approval failed.");
    } finally {
      setBusy(null);
    }
  }

  async function confirmReject() {
    if (!reject) return;
    if (!reason.trim()) return toast.error("Please enter a reason for rejection.");
    const id = reject.id;
    setBusy(id);
    try {
      await api.setStatus(id, "Rejected", reason.trim());
      toast.success(`${reject.fullName} rejected. The reason was recorded.`);
      setReject(null);
      setReason("");
      load();
    } catch {
      toast.error("Action failed. Is the API running?");
    } finally {
      setBusy(null);
    }
  }

  // Recipient the email will go to - the applicant's own email, else the on-behalf submitter's.
  function recipientOf(m: VerifyQueueItem): string | null {
    return m.email || m.submitterDetails?.email || null;
  }

  function openEmail(m: VerifyQueueItem) {
    setEmailFor(m);
    setEmailSubject(`CSI Tamil Parish Matrimony - Please update your contact details (${m.referenceId})`);
    setEmailBody(
      `Dear ${m.fullName},\n\n` +
        `Greetings in the name of our Lord and Saviour Jesus Christ.\n\n` +
        `We are happy to receive your marriage profile on the CSI Tamil Parish, Dubai website. ` +
        `However, we were unable to reach you on the contact number you provided. Please correct and ` +
        `update your contact details so that we can proceed with the next level of approvals.\n\n` +
        `We pray for you. God bless.\n\n` +
        `${me?.name ?? "CSI Tamil Parish"}\n` +
        `CSI Tamil Parish, Dubai`,
    );
  }

  async function sendEmail() {
    if (!emailFor) return;
    if (!emailSubject.trim() || !emailBody.trim()) return toast.error("Please fill in the subject and the message.");
    setEmailSending(true);
    try {
      const { to } = await api.sendContactEmail(emailFor.id, emailSubject.trim(), emailBody.trim());
      toast.success(`Email sent to ${to}.`);
      setEmailFor(null);
    } catch (e) {
      toast.error(String(e).replace(/^\d+:\s*/, "") || "Could not send the email.");
    } finally {
      setEmailSending(false);
    }
  }

  const myRank = me ? (ROLE_RANK[me.role] ?? 0) : 0;

  return (
    <>
      <AdminHeader
        title="Verification Queue"
        subtitle="Three-level approval - Initial check → Admin review → Final approval."
      />
      <div className="p-7">
        <div className="mb-4 rounded-lg border border-brand-green/25 bg-brand-green/10 px-4 py-3 text-sm text-brand-green">
          🕊️ Each listing needs <b>3 levels</b> of approval before it goes live. {me && <>You are signed in as <b>{me.name}</b> ({me.role}).</>}
        </div>

        {rows === null ? (
          <div className="space-y-3"><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>
        ) : rows.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">No profiles waiting - all caught up. 🕊️</Card>
        ) : (
          <div className="space-y-5">
            {rows.map((m, i) => {
              const nextLevel = m.approvalLevel + 1;
              const items = checklist[nextLevel] ?? [];
              const done = checked[m.id] ?? [];
              const allChecked = items.every((it) => done.includes(it));
              const canApprove = myRank >= (LEVEL_MIN_RANK[nextLevel] ?? 99);
              const alreadyApproved = me?.role !== "Super Admin" && m.approvals.some((a) => a.byName === me?.name);
              // The photo is mandatory: no level can be approved until the member adds one (also enforced server-side).
              const noPhoto = !m.mainPhotoUrl;
              return (
                <Card key={m.id} className="p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar name={m.fullName} photo={m.mainPhotoUrl} i={i} />
                    <div className="group relative min-w-0 flex-1">
                      <Link href={`/admin/members/${m.id}`} className="text-[15px] font-semibold hover:text-maroon hover:underline">
                        {m.fullName} {m.mainPhotoUrl && <span title="Has photo">📷</span>}
                        {noPhoto && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800" title="Cannot be approved until the member adds a photo">No photo</span>
                        )}
                      </Link>
                      <div className="text-[12.5px] text-muted-foreground">
                        {m.referenceId} · {m.gender === "Female" ? "Bride" : "Groom"} · {m.denomination} · {m.congregation}
                        <span className="ml-1.5 cursor-help text-maroon/70" title="Hover for contact details">📞</span>
                        {m.submitterDetails && (
                          <span className="ml-1.5 rounded bg-maroon/10 px-1.5 py-0.5 text-[11px] font-semibold text-maroon" title="Submitted on behalf - hover for the consent form">On behalf</span>
                        )}
                      </div>
                      {/* Hover to reveal contact details for the checklist review */}
                      <div className="absolute left-0 top-full z-30 hidden w-72 rounded-lg border border-border bg-white p-3 text-[12.5px] shadow-xl group-hover:block">
                        <div className="mb-1.5 font-semibold text-maroon">Contact details</div>
                        <dl className="grid grid-cols-[84px_1fr] gap-x-2 gap-y-1">
                          <dt className="text-muted-foreground">Membership Card</dt>
                          <dd className="font-medium">{m.membershipNo || "-"}</dd>
                          <dt className="text-muted-foreground">Mobile</dt>
                          <dd className="font-medium">{m.mobile || "-"}</dd>
                          {m.mobile2 && (
                            <>
                              <dt className="text-muted-foreground">Mobile 2</dt>
                              <dd className="font-medium">{m.mobile2}</dd>
                            </>
                          )}
                          <dt className="text-muted-foreground">DOB</dt>
                          <dd className="font-medium">{m.dateOfBirth ? new Date(m.dateOfBirth).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"}</dd>
                          {m.marriageDate && (
                            <>
                              <dt className="text-muted-foreground">Marriage date</dt>
                              <dd className="font-medium">{new Date(m.marriageDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</dd>
                            </>
                          )}
                          <dt className="text-muted-foreground">Email</dt>
                          <dd className="break-all font-medium">{m.email || "-"}</dd>
                          <dt className="text-muted-foreground">Local ref.</dt>
                          <dd className="font-medium">{m.localReferenceName || "-"}</dd>
                          <dt className="text-muted-foreground">Local ref. contact</dt>
                          <dd className="break-all font-medium">{m.localReferenceContact || "-"}</dd>
                          {(m.congregation === "India" || m.congregation === "Other") && (
                            <>
                              <dt className="text-muted-foreground">Presbyter</dt>
                              <dd className="font-medium">{m.presbyterName || "-"}</dd>
                              <dt className="text-muted-foreground">Presbyter contact</dt>
                              <dd className="break-all font-medium">{m.presbyterContact || "-"}</dd>
                            </>
                          )}
                          {m.congregation === "Other" && (
                            <>
                              <dt className="text-muted-foreground">Reference</dt>
                              <dd className="font-medium">{m.refereeName || "-"}</dd>
                              <dt className="text-muted-foreground">Reference contact</dt>
                              <dd className="break-all font-medium">{m.refereeContact || "-"}</dd>
                            </>
                          )}
                        </dl>
                        <div className="mt-2.5 border-t border-border pt-2">
                          <div className="mb-1.5 font-semibold text-maroon">Partner expectations</div>
                          <dl className="grid grid-cols-[84px_1fr] gap-x-2 gap-y-1">
                            <dt className="text-muted-foreground">Expects</dt>
                            <dd className="font-medium">{m.expectations || "-"}</dd>
                            <dt className="text-muted-foreground">Caste</dt>
                            <dd className="font-medium">{isCasteUndisclosed(m.partnerCaste) ? "Prefer not to disclose" : (m.partnerCaste || "-")}</dd>
                            <dt className="text-muted-foreground">Denom.</dt>
                            <dd className="font-medium">{m.partnerDenomination === "Any" ? "Any denomination" : (m.partnerDenomination || "-")}</dd>
                            <dt className="text-muted-foreground">Education</dt>
                            <dd className="font-medium">{m.partnerEducation || "-"}</dd>
                            <dt className="text-muted-foreground">Profession</dt>
                            <dd className="font-medium">{m.partnerProfession || "-"}</dd>
                          </dl>
                        </div>
                        {m.submitterDetails && (
                          <div className="mt-2.5 border-t border-border pt-2">
                            <div className="mb-1.5 font-semibold text-maroon">Submitted on behalf</div>
                            <dl className="grid grid-cols-[84px_1fr] gap-x-2 gap-y-1">
                              <dt className="text-muted-foreground">Relationship</dt>
                              <dd className="font-medium">{m.submitterDetails.relationship === "Other" ? (m.submitterDetails.relationshipOther || "Other") : m.submitterDetails.relationship}</dd>
                              <dt className="text-muted-foreground">Name</dt>
                              <dd className="font-medium">{m.submitterDetails.name}</dd>
                              <dt className="text-muted-foreground">Mobile</dt>
                              <dd className="font-medium">{m.submitterDetails.mobile}</dd>
                              <dt className="text-muted-foreground">Email</dt>
                              <dd className="break-all font-medium">{m.submitterDetails.email}</dd>
                              <dt className="text-muted-foreground">Location</dt>
                              <dd className="font-medium">{[m.submitterDetails.city, m.submitterDetails.country].filter(Boolean).join(", ")}</dd>
                              <dt className="text-muted-foreground">Church</dt>
                              <dd className="font-medium">{m.submitterDetails.churchMembership}</dd>
                              <dt className="text-muted-foreground">Preferred</dt>
                              <dd className="font-medium">{m.submitterDetails.preferredContact}</dd>
                              <dt className="text-muted-foreground">Consent</dt>
                              <dd className="font-medium">{m.submitterDetails.declaration && m.submitterDetails.consent ? "Declaration + consent given" : "Incomplete"}</dd>
                            </dl>
                          </div>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm" variant="outline"
                      onClick={() => openEmail(m)}
                      title="Email the applicant (e.g. if the phone number is unreachable)"
                      className="border-maroon/40 text-maroon hover:bg-maroon/5"
                    >
                      ✉ Email
                    </Button>
                    <Button
                      size="sm" variant="outline"
                      disabled={busy === m.id}
                      onClick={() => { setReject(m); setReason(""); }}
                      className="border-destructive/40 text-destructive hover:bg-destructive/5"
                    >
                      ✕ Reject
                    </Button>
                  </div>

                  {/* Level progress */}
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {[1, 2, 3].map((lv) => {
                      const appr = m.approvals.find((a) => a.level === lv);
                      return <LevelPill key={lv} level={lv} done={m.approvalLevel >= lv} current={nextLevel === lv} by={appr?.byName} />;
                    })}
                  </div>

                  {/* Recorded remarks from completed levels */}
                  {m.approvals.some((a) => a.remarks) && (
                    <div className="mt-2 space-y-1">
                      {m.approvals.filter((a) => a.remarks).map((a) => (
                        <div key={a.level} className="rounded-md border border-border bg-muted/20 px-2.5 py-1.5 text-[12px] leading-snug">
                          <span className="font-semibold text-maroon">L{a.level} {LEVEL_LABEL[a.level]}{a.byName ? ` · ${a.byName}` : ""}:</span>{" "}
                          <span className="text-foreground/80">{a.remarks}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Next-level checklist + approve */}
                  <div className="mt-4 rounded-lg border border-border bg-muted/30 p-4">
                    <div className="mb-2 text-[12.5px] font-bold uppercase tracking-wide text-maroon">
                      Level {nextLevel} · {LEVEL_LABEL[nextLevel]} — checklist
                    </div>
                    {!canApprove ? (
                      <p className="text-sm text-muted-foreground">
                        Awaiting <b>Level {nextLevel}</b> approval by a higher role. Your role ({me?.role ?? "-"}) can&apos;t approve this level.
                      </p>
                    ) : alreadyApproved ? (
                      <p className="text-sm text-muted-foreground">You approved an earlier level - this level needs a different approver.</p>
                    ) : (
                      <>
                        {noPhoto && (
                          <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
                            This profile has no photo, so it can&apos;t be approved yet. Ask the member to add one (you can use ✉ Email above).
                          </div>
                        )}
                        <div className="space-y-2">
                          {items.map((it) => (
                            <label key={it} className="flex cursor-pointer items-start gap-2 text-sm">
                              <input type="checkbox" className="mt-1" checked={done.includes(it)} onChange={() => toggle(m.id, it)} />
                              <span>{it}</span>
                            </label>
                          ))}
                        </div>
                        <div className="mt-3 space-y-1">
                          <label className="text-[12px] font-semibold text-muted-foreground">Verification remarks <span className="font-normal">(optional)</span></label>
                          <Textarea
                            rows={2}
                            value={remarks[m.id] ?? ""}
                            onChange={(e) => setRemarks((r) => ({ ...r, [m.id]: e.target.value }))}
                            placeholder={`Notes for Level ${nextLevel} (e.g. spoke to the presbyter, documents seen)…`}
                          />
                        </div>
                        <Button
                          size="sm"
                          disabled={busy === m.id || !allChecked || noPhoto}
                          onClick={() => approve(m)}
                          className="mt-3 bg-brand-green text-white hover:bg-brand-green/90"
                        >
                          ✓ Approve Level {nextLevel}{nextLevel === 3 ? " & publish" : ""}
                        </Button>
                        {noPhoto ? (
                          <span className="ml-2 text-[12px] text-muted-foreground">A photo is needed to enable.</span>
                        ) : (
                          !allChecked && <span className="ml-2 text-[12px] text-muted-foreground">Confirm all items to enable.</span>
                        )}
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={!!emailFor} onOpenChange={(o) => { if (!o) setEmailFor(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Email {emailFor?.fullName}</DialogTitle>
          </DialogHeader>
          {emailFor && !recipientOf(emailFor) ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              No email address is on file for this applicant, so a message can&apos;t be sent from here.
            </div>
          ) : (
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <Label>To</Label>
                <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
                  {emailFor ? recipientOf(emailFor) : ""}
                  {emailFor && !emailFor.email && emailFor.submitterDetails?.email && (
                    <span className="ml-2 text-[11px] text-muted-foreground">(on-behalf submitter)</span>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <Label>Subject</Label>
                <Input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Message</Label>
                <Textarea rows={11} value={emailBody} onChange={(e) => setEmailBody(e.target.value)} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailFor(null)}>Cancel</Button>
            <Button
              onClick={sendEmail}
              disabled={emailSending || !emailFor || !recipientOf(emailFor)}
              className="bg-maroon text-white hover:bg-maroon/90"
            >
              {emailSending ? "Sending…" : "Send email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reject} onOpenChange={(o) => { if (!o) { setReject(null); setReason(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject {reject?.fullName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label>Reason (recorded on the profile)</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="e.g. membership could not be verified." />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReject(null)}>Cancel</Button>
            <Button onClick={confirmReject} disabled={busy === reject?.id} className="bg-destructive text-white hover:bg-destructive/90">Reject profile</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
