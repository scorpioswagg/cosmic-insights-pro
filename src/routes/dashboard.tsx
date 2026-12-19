import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  listSavedBirthProfiles,
  listMyGeneratedReports,
  deleteBirthProfile,
  saveBirthProfile,
  updateBirthProfile,
  deleteGeneratedReport,
  getDefaultBirthProfileId,
  setDefaultBirthProfile,
  type SavedBirthProfile,
  type SavedGeneratedReport,
} from "@/lib/dashboard/library.functions";
import { buildCosmicMeters, moonPhase, currentSkyInput, METER_METHOD, type CosmicMeter } from "@/lib/dashboard/cosmic-meters";
import { calculateChart } from "@/lib/astrology/swisseph-client";
import { tzOffsetHoursFor } from "@/lib/astrology/timezone";
import { downloadLuxuryReportPdf } from "@/lib/astrology/luxury-pdf";
import { BirthForm } from "@/components/astrology/BirthForm";
import type { BirthInput, ChartCalculation, BodyPosition } from "@/lib/astrology/types";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/dashboard")({
  ssr: false,
  component: DashboardPage,
  head: () => ({
    meta: [
      { title: "My Dashboard — Cosmic Blueprint" },
      {
        name: "description",
        content:
          "Your personal Cosmic Meters, daily outlook, saved birth charts, and every report you have generated.",
      },
      { property: "og:title", content: "My Dashboard — Cosmic Blueprint" },
      { property: "og:description", content: "Private saved birth profiles, daily sky insights, and evidence-based Cosmic Meters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: ({ error, reset }) => {
    const router = useRouter();
    const msg = error instanceof Error ? error.message : String(error);
    const needsAuth = msg.startsWith("Unauthorized");
    return (
      <main className="mx-auto max-w-2xl p-8 text-center">
        <h1 className="mb-2 text-2xl font-semibold">My Dashboard</h1>
        <p className="mb-4 text-sm text-muted-foreground">
          {needsAuth ? "Sign in to see your saved charts and reports." : msg}
        </p>
        <div className="flex justify-center gap-3">
          <Link to="/">
            <Button variant="outline">Home</Button>
          </Link>
          <Button
            onClick={() => {
              reset();
              router.invalidate();
            }}
          >
            Retry
          </Button>
        </div>
      </main>
    );
  },
});

function snapshotToChart(snapshot: Record<string, unknown> | null | undefined): ChartCalculation | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  try {
    return snapshot as unknown as ChartCalculation;
  } catch {
    return null;
  }
}

function MeterCard({ meter }: { meter: CosmicMeter }) {
  const score = meter.score;
  const pct = score === null ? 0 : score;
  const barColor =
    score === null
      ? "bg-muted"
      : score >= 56
        ? "bg-emerald-500/80"
        : score <= 44
          ? "bg-amber-500/80"
          : "bg-gold/70";
  return (
    <div className="glass rounded-xl border border-border/40 p-4 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-gold">{meter.label}</h3>
        <span className="text-lg font-display tabular-nums text-gradient-gold">
          {score === null ? "—" : score}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-border/50 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-[11px] text-muted-foreground">{meter.tone}</p>
      {meter.uncertainty && (
        <p className="text-[10px] text-amber-400/90 border border-amber-500/20 rounded px-2 py-1">
          {meter.uncertainty}
        </p>
      )}
      {meter.natalEvidence.map((e) => <p key={e} className="text-xs text-gold/80">{e}</p>)}
      {meter.evidence.slice(0, 2).map((e, i) => (
        <p key={i} className="text-[10px] text-muted-foreground/80 leading-snug">
          {e.description}
        </p>
      ))}
      {meter.evidence.length === 0 && <p className="text-xs text-muted-foreground">{score === null ? "Not enough reliable chart data for this meter." : "No close scoring aspects today; neutral baseline of 50."}</p>}
      {meter.evidence.length > 2 && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer text-gold">All planetary evidence</summary>{meter.evidence.map((e, i) => <p key={i} className="mt-2">{e.description}</p>)}</details>}
      <p className="text-[11px] text-muted-foreground/70 italic mt-auto">{meter.prompt}</p>
    </div>
  );
}

function DashboardPage() {
  const qc = useQueryClient();
  const fetchProfiles = useServerFn(listSavedBirthProfiles);
  const fetchReports = useServerFn(listMyGeneratedReports);
  const fetchDefaultId = useServerFn(getDefaultBirthProfileId);
  const runSetDefault = useServerFn(setDefaultBirthProfile);
  const runDeleteProfile = useServerFn(deleteBirthProfile);
  const runDeleteReport = useServerFn(deleteGeneratedReport);
  const runSaveProfile = useServerFn(saveBirthProfile);
  const runUpdateProfile = useServerFn(updateBirthProfile);
  const [editor, setEditor] = useState<{ profile: SavedBirthProfile | null } | null>(null);
  const [refreshSky, setRefreshSky] = useState(0);
  const [skyAsOf, setSkyAsOf] = useState<string | null>(null);
  const [preview, setPreview] = useState<SavedGeneratedReport | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [meters, setMeters] = useState<CosmicMeter[] | null>(null);
  const [transitBodies, setTransitBodies] = useState<BodyPosition[] | null>(null);
  const [metersLoading, setMetersLoading] = useState(false);
  const [metersError, setMetersError] = useState<string | null>(null);

  const { data: profiles, isLoading: profilesLoading, error: profilesError } = useQuery({
    queryKey: ["saved-birth-profiles"],
    queryFn: () => fetchProfiles(),
    retry: false,
  });

  const { data: defaultId, isLoading: defaultLoading, error: defaultError } = useQuery({
    queryKey: ["default-birth-profile-id"],
    queryFn: () => fetchDefaultId(),
    retry: false,
  });

  const { data: reports, isLoading: reportsLoading, error: reportsError } = useQuery({
    queryKey: ["my-generated-reports"],
    queryFn: () => fetchReports(),
    retry: false,
  });

  // Prefer explicit selection → default → first profile
  useEffect(() => {
    if (defaultLoading) return;
    if (!profiles?.length) { setSelectedId(null); return; }
    if (selectedId && profiles.some((p) => p.id === selectedId)) return;
    if (defaultId && profiles.some((p) => p.id === defaultId)) {
      setSelectedId(defaultId);
      return;
    }
    setSelectedId(profiles[0]?.id ?? null);
  }, [profiles, defaultId, defaultLoading, selectedId]);

  const selectedProfile = useMemo(
    () => profiles?.find((p) => p.id === selectedId) ?? null,
    [profiles, selectedId],
  );

  // Build natal chart + current transits client-side for Cosmic Meters
  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!selectedProfile) {
        setMeters(null);
        setTransitBodies(null);
        setMetersLoading(false);
        setMetersError(null);
        setSkyAsOf(null);
        return;
      }
      setMeters(null);
      setTransitBodies(null);
      setMetersLoading(true);
      setMetersError(null);
      try {
        const p = selectedProfile;
        const tz = p.timezone || "UTC";
        const time = p.time_unknown ? "12:00" : p.time;
        const natalOffset = tzOffsetHoursFor(`${p.date}T${time}`, tz);
        const natal = await calculateChart({
          name: p.name,
          date: p.date,
          time,
          place: p.place,
          latitude: p.latitude,
          longitude: p.longitude,
          timezone: tz,
          tzOffsetHours: natalOffset,
          timeUnknown: p.time_unknown,
        });

        const now = new Date();
        const transitChart = await calculateChart(currentSkyInput(natal.input, now));

        if (cancelled) return;
        const transitList = transitChart.bodies.filter((b) =>
          ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"].includes(
            b.name,
          ),
        );
        setSkyAsOf(now.toISOString());
        setTransitBodies(transitList);
        setMeters(buildCosmicMeters(natal, transitList));
      } catch (e) {
        if (!cancelled) {
          setMetersError((e as Error).message || "Could not calculate Cosmic Meters");
          setMeters(null);
          setTransitBodies(null);
        }
      } finally {
        if (!cancelled) setMetersLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [selectedProfile, refreshSky]);

  const phase = useMemo(() => (transitBodies ? moonPhase(transitBodies) : null), [transitBodies]);
  const sunNow = transitBodies?.find((b) => b.name === "Sun");
  const moonNow = transitBodies?.find((b) => b.name === "Moon");

  const editorSeed = useMemo<BirthInput | null>(() => {
    const p = editor?.profile;
    return p ? { name: p.name, date: p.date, time: p.time, place: p.place, latitude: p.latitude, longitude: p.longitude, timezone: p.timezone, timeUnknown: p.time_unknown, tzOffsetHours: 0 } : null;
  }, [editor]);

  const saveProfileMut = useMutation({
    mutationFn: (input: BirthInput) => editor?.profile
      ? runUpdateProfile({ data: { ...input, id: editor.profile.id } })
      : runSaveProfile({ data: input }),
    onSuccess: (profile) => {
      setSelectedId(profile.id);
      setEditor(null);
      toast.success("Birth profile saved");
      qc.invalidateQueries({ queryKey: ["saved-birth-profiles"] });
      qc.invalidateQueries({ queryKey: ["default-birth-profile-id"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setDefaultMut = useMutation({
    mutationFn: (id: string | null) => runSetDefault({ data: { id } }),
    onSuccess: () => {
      toast.success("Default profile updated");
      qc.invalidateQueries({ queryKey: ["default-birth-profile-id"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delProfile = useMutation({
    mutationFn: (id: string) => runDeleteProfile({ data: { id } }),
    onSuccess: () => {
      toast.success("Person removed");
      qc.invalidateQueries({ queryKey: ["saved-birth-profiles"] });
      qc.invalidateQueries({ queryKey: ["default-birth-profile-id"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delReport = useMutation({
    mutationFn: (id: string) => runDeleteReport({ data: { id } }),
    onSuccess: () => {
      toast.success("Report removed");
      setPreview(null);
      qc.invalidateQueries({ queryKey: ["my-generated-reports"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function usePerson(p: SavedBirthProfile) {
    try {
      sessionStorage.setItem(
        "cb_prefill_birth",
        JSON.stringify({
          name: p.name,
          date: p.date,
          time: p.time,
          place: p.place,
          latitude: p.latitude,
          longitude: p.longitude,
          timezone: p.timezone,
          timeUnknown: p.time_unknown,
        }),
      );
    } catch {
      // ignore
    }
    window.location.href = "/?prefill=1";
  }

  function downloadPdf(r: SavedGeneratedReport) {
    const chart = snapshotToChart(r.chart_snapshot);
    if (!chart) {
      toast.error("Chart data missing for this report — cannot build PDF.");
      return;
    }
    const partner = snapshotToChart(r.partner_snapshot ?? undefined);
    downloadLuxuryReportPdf(
      {
        reportId: r.report_id,
        title: r.report_title,
        markdown: r.markdown,
        generatedAt: r.generated_at,
      },
      chart,
      partner,
    );
    toast.success("PDF download started");
  }

  function downloadMarkdown(r: SavedGeneratedReport) {
    const content = `# ${r.report_title}\n\nFor ${r.chart_name}${
      r.partner_name ? ` & ${r.partner_name}` : ""
    }\nGenerated ${new Date(r.generated_at).toLocaleString()}\n\n---\n\n${r.markdown}`;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${r.report_title.replace(/[^\w]+/g, "-")}-${r.chart_name.replace(/\s+/g, "-")}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-gold mb-1">Member library</p>
          <h1 className="text-3xl font-display text-gradient-gold">My Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-xl">
            Cosmic Meters and daily outlook for your selected birth chart. Saved people and every
            report you generate stay here permanently.
          </p>
        </div>
        <Link to="/">
          <Button variant="outline">Back to chart</Button>
        </Link>
      </div>

      {profilesError && <div role="alert" className="mb-6 glass rounded-xl p-4 space-y-3">
        <p>{profilesError.message.startsWith("Unauthorized") ? "Sign in to see your private birth profiles and Cosmic Meters." : "We could not load your saved birth profiles. Please try again."}</p>
        <Link to="/"><Button variant="outline">Go to home to sign in</Button></Link>
        <Button variant="outline" onClick={() => { void qc.invalidateQueries({ queryKey: ["saved-birth-profiles"] }); void qc.invalidateQueries({ queryKey: ["default-birth-profile-id"] }); }}>Retry profiles</Button>
      </div>}
      {defaultError && !profilesError && <p role="alert" className="mb-4 text-sm text-destructive">Your default profile could not be loaded. Try reloading this page.</p>}
      {!profilesLoading && !profilesError && <div className="mb-6"><Button onClick={() => { saveProfileMut.reset(); setEditor({ profile: null }); }}>Add birth profile</Button></div>}
      {editor && <section aria-label="Birth profile editor" className="mb-8">
        <BirthForm key={editor.profile?.id ?? "new"} seed={editorSeed} isAuthed title={editor.profile ? "Edit birth profile" : "Add birth profile"} submitLabel="Save birth profile" hideGuide busy={saveProfileMut.isPending} onSubmit={(input) => saveProfileMut.mutate(input)} />
        {saveProfileMut.error && <p role="alert" className="mt-2 text-sm text-destructive">{saveProfileMut.error.message}</p>}
        <Button className="mt-3" variant="outline" disabled={saveProfileMut.isPending} onClick={() => setEditor(null)}>Cancel editing</Button>
      </section>}

      {/* Profile selector */}
      <section className="mb-8 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Active chart</h2>
          <span className="text-xs text-muted-foreground">
            {profilesLoading ? "Loading…" : `${profiles?.length ?? 0} saved`}
          </span>
        </div>
        {!profilesLoading && !profilesError && (profiles?.length ?? 0) === 0 && (
          <p className="text-sm text-muted-foreground glass rounded-xl p-4">
            No saved people yet. Choose Add birth profile above to save your birth details privately and see your Cosmic Meters.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {(profiles ?? []).map((p) => {
            const active = p.id === selectedId;
            const isDefault = p.id === defaultId;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(p.id)}
                className={`rounded-full px-3 py-1.5 text-xs border transition ${
                  active
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border/50 text-muted-foreground hover:border-gold/40"
                }`}
              >
                {p.name}
                {isDefault ? " · Default" : ""}
              </button>
            );
          })}
        </div>
        {selectedProfile && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {selectedProfile.date} ·{" "}
              {selectedProfile.time_unknown ? "time unknown" : selectedProfile.time} ·{" "}
              {selectedProfile.place}
            </span>
            {selectedProfile.id !== defaultId && (
              <Button
                size="sm"
                variant="outline"
                disabled={setDefaultMut.isPending}
                onClick={() => setDefaultMut.mutate(selectedProfile.id)}
              >
                Set as Default
              </Button>
            )}
            {selectedProfile.id === defaultId && (
              <span className="text-gold text-[11px] uppercase tracking-widest">Default profile</span>
            )}
          </div>
        )}
      </section>

      {/* Daily Cosmic Snapshot */}
      <section className="mb-8 glass rounded-xl border border-border/40 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Daily Cosmic Snapshot</h2>
          <Button size="sm" variant="outline" disabled={!selectedProfile || metersLoading} onClick={() => setRefreshSky((n) => n + 1)}>Refresh sky</Button>
        </div>
        {skyAsOf && !metersLoading && <p className="text-xs text-muted-foreground">Calculated at {new Date(skyAsOf).toLocaleString()} · current planetary positions</p>}
        {selectedProfile?.time_unknown && <p className="text-sm text-gold">Birth time unknown: natal positions use noon estimates. Rising sign and houses are not interpreted; the uncertain natal Moon is excluded from meter scores.</p>}
        {metersLoading && <p className="text-sm text-muted-foreground">Calculating current sky…</p>}
        {metersError && <p className="text-sm text-destructive">{metersError}</p>}
        {!metersLoading && !metersError && transitBodies && (
          <div className="grid gap-3 sm:grid-cols-3 text-sm">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Sun</p>
              <p className="text-gold">
                {sunNow ? `${sunNow.sign} ${sunNow.signDegree.toFixed(1)}°` : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Moon</p>
              <p className="text-gold">
                {moonNow ? `${moonNow.sign} ${moonNow.signDegree.toFixed(1)}°` : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Moon phase</p>
              <p className="text-gold">
                {phase ? `${phase.name} · ${phase.illumination}%` : "—"}
              </p>
            </div>
          </div>
        )}
        {!selectedProfile && !profilesLoading && (
          <p className="text-sm text-muted-foreground">Select a saved birth profile to see today’s sky.</p>
        )}
      </section>

      {/* Cosmic Meters */}
      <section className="mb-12 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Cosmic Meters</h2>
          <span className="text-xs text-muted-foreground">0–100 relative ease scores</span>
        </div>
        <p className="text-sm text-muted-foreground">Reflective astrology tools, not medical or scientific assessments, guaranteed predictions, or measurements of your actual energy.</p>
        <details className="glass rounded-xl p-4 text-sm text-muted-foreground"><summary className="cursor-pointer text-gold">How Cosmic Meters are calculated</summary><p className="mt-3 leading-relaxed">{METER_METHOD}</p></details>
        {metersLoading && (
          <p className="text-sm text-muted-foreground glass rounded-xl p-4">Loading meters…</p>
        )}
        {!metersLoading && meters && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {meters.map((m) => (
              <MeterCard key={m.id} meter={m} />
            ))}
          </div>
        )}
        {!metersLoading && !meters && selectedProfile && !metersError && (
          <p className="text-sm text-muted-foreground">Meters will appear once the chart is calculated.</p>
        )}
      </section>

      <section className="mb-12 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Saved people</h2>
          <span className="text-xs text-muted-foreground">
            {profilesLoading ? "Loading…" : `${profiles?.length ?? 0} saved`}
          </span>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {(profiles ?? []).map((p) => (
            <li
              key={p.id}
              className="glass rounded-xl border border-border/40 p-4 flex flex-col gap-3"
            >
              <div>
                <p className="font-medium text-gold">
                  {p.name}
                  {p.id === defaultId ? (
                    <span className="ml-2 text-[10px] uppercase tracking-widest text-gold/70">
                      Default
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {p.date} · {p.time_unknown ? "time unknown" : p.time} · {p.place}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setSelectedId(p.id)}>
                  View meters
                </Button>
                <Button size="sm" variant="outline" onClick={() => { saveProfileMut.reset(); setEditor({ profile: p }); }}>Edit profile</Button>
                <Button size="sm" variant="outline" onClick={() => usePerson(p)}>
                  Use in birth form
                </Button>
                {p.id !== defaultId && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={setDefaultMut.isPending}
                    onClick={() => setDefaultMut.mutate(p.id)}
                  >
                    Set default
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { if (window.confirm(`Remove ${p.name} from your saved birth profiles?`)) delProfile.mutate(p.id); }}
                  disabled={delProfile.isPending}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Generated reports</h2>
          <span className="text-xs text-muted-foreground">
            {reportsLoading ? "Loading…" : `${reports?.length ?? 0} saved`}
          </span>
        </div>
        {reportsError && <div role="alert" className="text-sm text-destructive">Could not load your saved reports. <Button variant="outline" onClick={() => { void qc.invalidateQueries({ queryKey: ["my-generated-reports"] }); }}>Retry reports</Button></div>}
        {!reportsLoading && !reportsError && (reports?.length ?? 0) === 0 && (
          <p className="text-sm text-muted-foreground glass rounded-xl p-4">
            No reports yet. Generate a reading from your chart page — it will appear here with a
            PDF download button.
          </p>
        )}
        <ul className="space-y-3">
          {(reports ?? []).map((r) => (
            <li
              key={r.id}
              className="glass rounded-xl border border-border/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="font-medium">{r.report_title}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {r.chart_name}
                  {r.partner_name ? ` × ${r.partner_name}` : ""} ·{" "}
                  {new Date(r.generated_at).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button size="sm" onClick={() => downloadPdf(r)}>
                  Download PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => downloadMarkdown(r)}>
                  Markdown
                </Button>
                <Button size="sm" variant="outline" onClick={() => setPreview(r)}>
                  View
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => delReport.mutate(r.id)}
                  disabled={delReport.isPending}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="glass max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gold/20 p-6 shadow-deep">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl text-gradient-gold">{preview.report_title}</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {preview.chart_name}
                  {preview.partner_name ? ` × ${preview.partner_name}` : ""}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setPreview(null)}>
                Close
              </Button>
            </div>
            <div className="mb-4 flex gap-2">
              <Button size="sm" onClick={() => downloadPdf(preview)}>
                Download PDF
              </Button>
              <Button size="sm" variant="outline" onClick={() => downloadMarkdown(preview)}>
                Markdown
              </Button>
            </div>
            <pre className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground font-sans">
              {preview.markdown.slice(0, 12000)}
              {preview.markdown.length > 12000 ? "\n\n…(truncated for PDF download)" : ""}
            </pre>
          </div>
        </div>
      )}
    </main>
  );
}
