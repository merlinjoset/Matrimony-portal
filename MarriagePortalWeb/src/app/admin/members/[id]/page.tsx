"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminHeader, Pill, statusTone } from "@/components/admin/admin-ui";
import { ImageLightbox } from "@/components/image-lightbox";
import { api } from "@/lib/api";
import { youtubeId } from "@/lib/video";
import { parseSiblings } from "@/lib/siblings";
import type { ProfileDetail, ProfileStatus } from "@/lib/types";
import { isPartnerCasteNoBar } from "@/lib/caste";

const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

function Row({ label, value }: { label: string; value?: string | number | null }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="grid grid-cols-[160px_1fr] gap-3 py-1.5">
      <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-[15px]">{value}</dd>
    </div>
  );
}

function SiblingsRow({ raw }: { raw?: string | null }) {
  const parsed = parseSiblings(raw);
  if (!parsed) return null;
  if (typeof parsed === "string") return <Row label="Siblings" value={parsed} />;
  return (
    <div className="grid grid-cols-[160px_1fr] gap-3 py-1.5">
      <dt className="text-sm font-semibold text-muted-foreground">Siblings</dt>
      <dd className="text-[15px]">
        <ul className="space-y-0.5">
          {parsed.map((s, i) => (
            <li key={i}>
              {s.name}
              {s.status ? ` (${s.status})` : ""}
              {s.occupation ? ` - ${s.occupation}` : ""}
            </li>
          ))}
        </ul>
      </dd>
    </div>
  );
}

export default function AdminMemberDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [p, setP] = useState<ProfileDetail | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reasonMode, setReasonMode] = useState<"reject" | "suspend" | null>(null);
  const [reason, setReason] = useState("");
  const [zoom, setZoom] = useState(false);

  const load = useCallback(() => {
    api.getProfile(id).then(setP).catch(() => setError(true));
  }, [id]);
  useEffect(load, [load]);

  async function setStatus(status: ProfileStatus, label: string) {
    setBusy(true);
    try {
      await api.setStatus(id, status);
      toast.success(`Status changed to ${label}.`);
      load();
    } catch {
      toast.error("Action failed. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  async function confirmReason() {
    if (!reason.trim()) return toast.error("Please enter a reason.");
    const status = reasonMode === "suspend" ? "Suspended" : "Rejected";
    setBusy(true);
    try {
      await api.setStatus(id, status, reason.trim());
      toast.success(status === "Suspended" ? "Profile suspended. The reason was recorded." : "Profile rejected. The reason was recorded.");
      setReasonMode(null);
      setReason("");
      load();
    } catch {
      toast.error("Action failed. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <>
        <AdminHeader title="Member" />
        <div className="p-7">
          <Link href="/admin/members" className="text-sm font-semibold text-maroon">← Back to members</Link>
          <p className="mt-4 text-muted-foreground">Could not load this profile.</p>
        </div>
      </>
    );
  }

  if (!p) {
    return (
      <>
        <AdminHeader title="Member" />
        <div className="space-y-4 p-7">
          <Skeleton className="h-5 w-32" />
          <div className="grid gap-6 md:grid-cols-[280px_1fr]">
            <Skeleton className="h-64 w-full rounded-2xl" />
            <div className="space-y-3"><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <AdminHeader
        title={p.fullName}
        subtitle={`${p.referenceId} · ${p.gender === "Female" ? "Bride" : "Groom"}${p.age ? ` · ${p.age} yrs` : ""}`}
        action={<Pill tone={statusTone(p.status)}>{p.status}</Pill>}
      />
      <div className="p-7">
        <Link href="/admin/members" className="mb-4 inline-block text-sm font-semibold text-maroon">← Back to members</Link>

        {(p.status === "Rejected" || p.status === "Suspended") && p.statusNote && (
          <div className="mb-5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
            <span className="font-bold text-destructive">{p.status} - reason:</span>{" "}
            <span className="text-foreground">{p.statusNote}</span>
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-[280px_1fr]">
          <div>
            <div className="grid h-64 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-maroon to-brand-green text-7xl font-bold text-white">
              {p.mainPhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.mainPhotoUrl}
                  alt={p.fullName}
                  onClick={() => setZoom(true)}
                  className="h-full w-full cursor-zoom-in object-cover"
                />
              ) : (
                initials(p.fullName)
              )}
            </div>

            {/* Admin status actions */}
            <Card className="mt-4 p-4">
              <div className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-muted-foreground">Actions</div>
              <div className="grid gap-2">
                <Button size="sm" variant="outline" render={<Link href={`/admin/members/${id}/edit`} />} nativeButton={false}>
                  ✏️ Edit profile
                </Button>
                <Button size="sm" variant="outline" render={<Link href={`/admin/members/${id}/print`} target="_blank" />} nativeButton={false}>
                  🖨️ Print resume
                </Button>
                {p.status === "Pending" && (
                  <>
                    <Button size="sm" render={<Link href="/admin/verify" />} nativeButton={false} className="bg-brand-green text-white hover:bg-brand-green/90">
                      Verify in queue →
                    </Button>
                    <p className="text-[12px] leading-snug text-muted-foreground">
                      A profile is approved only after the 3-level verification (Initial check → Admin review → Final approval). It cannot be approved directly here.
                    </p>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => { setReasonMode("reject"); setReason(""); }} className="border-destructive/40 text-destructive hover:bg-destructive/5">✕ Reject</Button>
                  </>
                )}
                {p.status === "Rejected" && (
                  <>
                    <Button size="sm" disabled={busy} onClick={() => setStatus("Pending", "Pending")} className="bg-brand-green text-white hover:bg-brand-green/90">Re-open for verification</Button>
                    <p className="text-[12px] leading-snug text-muted-foreground">Sends it back to the 3-level Verification Queue.</p>
                  </>
                )}
                {(p.status === "Verified" || p.status === "Active") && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { setReasonMode("suspend"); setReason(""); }} className="border-destructive/40 text-destructive hover:bg-destructive/5">Suspend</Button>
                )}
                {p.status === "Suspended" && (
                  <Button size="sm" disabled={busy} onClick={() => setStatus("Active", "Active")} className="bg-brand-green text-white hover:bg-brand-green/90">Reactivate</Button>
                )}
              </div>
            </Card>
          </div>

          <div>
            <Card className="mb-4 p-6">
              <h3 className="text-lg font-semibold text-maroon">Basic details</h3>
              <Separator className="my-3" />
              <dl>
                <Row label="Reference ID" value={p.referenceId} />
                <Row label="Membership card" value={p.membershipNo} />
                <Row label="Contact number" value={p.mobile} />
                <Row label="Contact number 2" value={p.mobile2} />
                <Row label="Email" value={p.email} />
                <Row label="Created for" value={p.createdFor} />
                <Row label="Looking for" value={p.lookingFor} />
                <Row
                  label="Date of birth / Age"
                  value={[
                    p.dateOfBirth ? new Date(p.dateOfBirth).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : null,
                    p.age ? `${p.age} yrs` : null,
                  ].filter(Boolean).join(" · ")}
                />
                <Row label="Height" value={p.height} />
                <Row label="Marital status" value={p.maritalStatus} />
                <Row label="Mother tongue" value={p.motherTongue} />
                <Row
                  label="Caste"
                  value={
                    [p.caste ?? (p.casteHidden ? "Not given yet" : null), p.casteHidden ? "Prefer not to disclose (hidden from members)" : null]
                      .filter(Boolean)
                      .join(" · ") || null
                  }
                />
                <Row label="Native place" value={p.nativePlace} />
                <Row label="Location" value={p.city} />
              </dl>
            </Card>

            <Card className="mb-4 p-6">
              <h3 className="text-lg font-semibold text-maroon">Faith &amp; church</h3>
              <Separator className="my-3" />
              <dl>
                <Row label="Denomination" value={p.denomination} />
                <Row label="Home parish" value={p.homeParish} />
                <Row label="Congregation" value={p.congregation} />
                {/* For non-UAE congregations, surface the presbyter so the team can verify by contacting them. */}
                {(p.congregation === "India" || p.congregation === "Other") && (
                  <>
                    <Row label="Presbyter name" value={p.presbyterName} />
                    <Row label="Presbyter contact" value={p.presbyterContact} />
                  </>
                )}
                {p.congregation === "Other" && (
                  <>
                    <Row label="Reference name" value={p.refereeName} />
                    <Row label="Reference contact" value={p.refereeContact} />
                  </>
                )}
                <Row label="Local reference" value={p.localReferenceName} />
                <Row label="Local ref. contact" value={p.localReferenceContact} />
                <Row label="Walk of faith" value={p.aboutFaith} />
                <Row label="Marriage date" value={p.marriageDate ? new Date(p.marriageDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : null} />
                <Row label="Success testimony" value={p.testimony} />
                <Row label="Testimony status" value={p.testimonyStatus === "Published" ? "Published" : p.testimonyStatus === "Pending" ? "Pending review" : null} />
                {p.testimonyVideoUrl && (
                  <div className="grid grid-cols-[160px_1fr] gap-3 py-1.5">
                    <dt className="text-sm font-semibold text-muted-foreground">Testimony video</dt>
                    <dd className="text-[15px]">
                      {youtubeId(p.testimonyVideoUrl) ? (
                        <div className="aspect-video max-w-md overflow-hidden rounded-lg bg-black">
                          <iframe
                            src={`https://www.youtube.com/embed/${youtubeId(p.testimonyVideoUrl)}`}
                            title="Testimony video"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="h-full w-full border-0"
                          />
                        </div>
                      ) : (
                        <a href={p.testimonyVideoUrl} target="_blank" rel="noreferrer" className="font-medium text-maroon underline">Watch video ↗</a>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </Card>

            {(p.fatherName || p.fatherOccupation || p.motherName || p.motherOccupation || p.siblingsDetails) && (
              <Card className="mb-4 p-6">
                <h3 className="text-lg font-semibold text-maroon">Family</h3>
                <Separator className="my-3" />
                <dl>
                  <Row label="Father's name" value={p.fatherName} />
                  <Row label="Father's occupation" value={p.fatherOccupation} />
                  <Row label="Mother's name" value={p.motherName} />
                  <Row label="Mother's occupation" value={p.motherOccupation} />
                  <SiblingsRow raw={p.siblingsDetails} />
                </dl>
              </Card>
            )}

            <Card className="mb-4 p-6">
              <h3 className="text-lg font-semibold text-maroon">Education &amp; profession</h3>
              <Separator className="my-3" />
              <dl>
                <Row label="Education" value={p.education} />
                <Row label="Profession" value={p.profession} />
                <Row label="Company" value={p.company} />
                <Row label="Present working place" value={p.workLocation} />
                <Row label="Salary" value={p.salary} />
              </dl>
            </Card>

            <Card className="mb-4 p-6">
              <h3 className="text-lg font-semibold text-maroon">Partner expectations</h3>
              <Separator className="my-3" />
              <dl>
                <Row label="Expectations" value={p.expectations} />
                <Row label="Preferred caste" value={isPartnerCasteNoBar(p.partnerCaste) ? "Caste no bar" : p.partnerCaste} />
                <Row label="Preferred denomination" value={p.partnerDenomination === "Any" ? "Any denomination" : p.partnerDenomination} />
                <Row label="Preferred education" value={p.partnerEducation} />
                <Row label="Preferred profession" value={p.partnerProfession} />
              </dl>
            </Card>

            {p.submitterDetails && (
              <Card className="p-6">
                <h3 className="text-lg font-semibold text-maroon">Submitted on behalf</h3>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground">Consent form completed by the person who registered this profile.</p>
                <Separator className="my-3" />
                <dl>
                  <Row
                    label="Relationship"
                    value={p.submitterDetails.relationship === "Other" ? (p.submitterDetails.relationshipOther || "Other") : p.submitterDetails.relationship}
                  />
                  <Row label="Name" value={p.submitterDetails.name} />
                  <Row label="Mobile / WhatsApp" value={p.submitterDetails.mobile} />
                  <Row label="Email" value={p.submitterDetails.email} />
                  <Row label="Country" value={p.submitterDetails.country} />
                  <Row label="City / Emirate / State" value={p.submitterDetails.city} />
                  <Row label="Church membership" value={p.submitterDetails.churchMembership} />
                  <Row label="Preferred contact" value={p.submitterDetails.preferredContact} />
                  <Row label="Declaration agreed" value={p.submitterDetails.declaration ? "Yes" : "No"} />
                  <Row label="Consent given" value={p.submitterDetails.consent ? "Yes" : "No"} />
                  <Row
                    label="Consent given at"
                    value={p.submitterDetails.submittedAt ? new Date(p.submitterDetails.submittedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null}
                  />
                </dl>
              </Card>
            )}
          </div>
        </div>
      </div>

      <Dialog open={reasonMode !== null} onOpenChange={(o) => { if (!o) { setReasonMode(null); setReason(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{reasonMode === "suspend" ? "Suspend" : "Reject"} {p.fullName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label>Reason for {reasonMode === "suspend" ? "suspension" : "rejection"} *</Label>
            <Textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Photo is unclear; membership could not be confirmed; details incomplete…"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReasonMode(null)}>Cancel</Button>
            <Button disabled={busy} onClick={confirmReason} className="bg-destructive text-white hover:bg-destructive/90">
              {reasonMode === "suspend" ? "Suspend profile" : "Reject profile"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {zoom && p.mainPhotoUrl && <ImageLightbox src={p.mainPhotoUrl} alt={p.fullName} onClose={() => setZoom(false)} />}
    </>
  );
}
