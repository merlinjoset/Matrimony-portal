"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Heart, PhoneCall } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminHeader, Avatar } from "@/components/admin/admin-ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { InsightProfile, ProfileInsights } from "@/lib/types";

const PERIODS: { days: number | null; label: string }[] = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 3 months" },
  { days: 365, label: "Last 12 months" },
  { days: null, label: "All time" },
];

const GENDERS: { value: "Male" | "Female" | null; label: string }[] = [
  { value: null, label: "Brides & grooms" },
  { value: "Female", label: "Brides" },
  { value: "Male", label: "Grooms" },
];

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[12.5px] font-semibold transition",
        active ? "border-maroon bg-maroon text-white" : "border-border bg-white text-foreground hover:border-maroon/40 hover:text-maroon",
      )}
    >
      {children}
    </button>
  );
}

function formatDay(d: string): string {
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function TopList({
  title,
  note,
  icon: Icon,
  unit,
  items,
  empty,
}: {
  title: string;
  note: string;
  icon: typeof Eye;
  unit: [string, string];
  items: InsightProfile[] | undefined;
  empty: string;
}) {
  const top = items?.[0]?.count ?? 0;
  return (
    <Card className="p-0">
      <div className="flex items-start gap-3 border-b border-border px-5 py-3.5">
        <Icon className="mt-0.5 size-5 shrink-0 text-maroon" />
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-[12.5px] text-muted-foreground">{note}</p>
        </div>
      </div>
      {items === undefined ? (
        <div className="space-y-3 p-5">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      ) : items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ol className="divide-y divide-border">
          {items.map((m, i) => (
            <li key={m.profileId}>
              <Link href={`/admin/members/${m.profileId}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-muted/40">
                <span className="w-5 shrink-0 text-right text-[12px] font-bold text-muted-foreground">{i + 1}</span>
                <Avatar name={m.fullName} photo={m.mainPhotoUrl} i={i} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{m.fullName}</div>
                  <div className="truncate text-[11.5px] text-muted-foreground">
                    {m.referenceId}
                    {m.gender ? ` · ${m.gender === "Female" ? "Bride" : "Groom"}` : ""}
                    {m.congregation ? ` · ${m.congregation}` : ""}
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-maroon/70" style={{ width: `${top ? Math.max(6, (m.count / top) * 100) : 0}%` }} />
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{m.detail}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-lg font-extrabold leading-none text-maroon">{m.count}</div>
                  <div className="text-[10.5px] text-muted-foreground">{m.count === 1 ? unit[0] : unit[1]}</div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export default function ProfileDashboard() {
  const [days, setDays] = useState<number | null>(null);
  const [gender, setGender] = useState<"Male" | "Female" | null>(null);
  const [data, setData] = useState<ProfileInsights | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .getProfileInsights(days, gender)
      .then((d) => { if (live) { setData(d); setError(false); } })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [days, gender]);

  // Show skeletons while the selected filters are loading
  const current = data && data.days === days && data.gender === gender ? data : null;
  const period = PERIODS.find((p) => p.days === days)?.label.toLowerCase() ?? "all time";

  const cards = [
    { icon: PhoneCall, n: current?.totals.requests, label: "Contact & photo requests" },
    { icon: Eye, n: current?.totals.views, label: current ? `Profile views, by ${current.totals.viewers} member${current.totals.viewers === 1 ? "" : "s"}` : "Profile views" },
    { icon: Heart, n: current?.totals.interests, label: "Expressions of interest" },
  ];

  const emptyFor = (what: string) => (days ? `No ${what} in the ${period}.` : `No ${what} yet.`);

  const viewsNote = current?.viewsTrackedSince
    ? `Different members who opened the profile (counted from ${formatDay(current.viewsTrackedSince)})`
    : "Different members who opened the profile";

  return (
    <>
      <AdminHeader title="Profile Dashboard" subtitle="Which profiles families contact, view and express interest in most" />
      <div className="p-5 sm:p-7">
        {error && (
          <p className="mb-5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            Could not load the dashboard. Please check your connection and try again.
          </p>
        )}

        <div className="mb-5 flex flex-wrap items-center gap-2">
          {PERIODS.map((p) => (
            <Chip key={p.label} active={days === p.days} onClick={() => setDays(p.days)}>{p.label}</Chip>
          ))}
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
          {GENDERS.map((g) => (
            <Chip key={g.label} active={gender === g.value} onClick={() => setGender(g.value)}>{g.label}</Chip>
          ))}
        </div>

        <div className="mb-6 grid grid-cols-3 gap-2.5 sm:gap-4">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <Card key={c.label} className="gap-0 p-3 sm:p-5">
                <Icon className="mb-1.5 size-4 text-maroon sm:mb-2 sm:size-5" />
                <div className="text-2xl font-extrabold text-maroon sm:text-3xl">
                  {c.n === undefined ? <Skeleton className="h-8 w-12" /> : c.n.toLocaleString()}
                </div>
                <div className="mt-1 text-[11.5px] leading-snug text-muted-foreground sm:text-[12.5px]">{c.label}</div>
              </Card>
            );
          })}
        </div>

        <div className="grid gap-5 xl:grid-cols-3">
          <TopList
            title="Most contacted"
            note="Contact-number and photo requests received (withdrawn ones not counted)"
            icon={PhoneCall}
            unit={["request", "requests"]}
            items={current?.mostContacted}
            empty={emptyFor("requests")}
          />
          <TopList
            title="Most viewed"
            note={viewsNote}
            icon={Eye}
            unit={["member", "members"]}
            items={current?.mostViewed}
            empty={current?.viewsTrackedSince ? emptyFor("profile views") : "Views are counted from now on. None recorded yet."}
          />
          <TopList
            title="Most expressed interest"
            note="Families who expressed interest in the profile"
            icon={Heart}
            unit={["interest", "interests"]}
            items={current?.mostInterest}
            empty={emptyFor("expressions of interest")}
          />
        </div>
      </div>
    </>
  );
}
