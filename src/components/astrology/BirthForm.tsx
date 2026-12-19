import { useEffect, useState } from "react";
import { geocodePlace, type GeocodeResult } from "@/lib/astrology/geocoding";
import type { BirthInput } from "@/lib/astrology/types";
import { KYLE_MERRITT_INPUT } from "@/lib/astrology/validation";

interface Props {
  onSubmit: (input: BirthInput) => void;
  busy?: boolean;
  isAuthed?: boolean;
  showSample?: boolean;
  onSignIn?: () => void;
  title?: string;
  submitLabel?: string;
  nameLabel?: string;
  hideGuide?: boolean;
  bare?: boolean;
  seed?: BirthInput | null;
}

function parseSeedIntoFields(seed: BirthInput) {
  const [y, m, d] = seed.date.split("-");
  const [hhRaw, mmRaw] = (seed.time || "12:00").split(":").map((v) => parseInt(v, 10));
  const hh = Number.isFinite(hhRaw) ? hhRaw : 12;
  const mm = Number.isFinite(mmRaw) ? mmRaw : 0;
  const isPM = hh >= 12;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return {
    name: seed.name,
    year: y || "",
    month: m ? String(parseInt(m, 10)) : "",
    day: d ? String(parseInt(d, 10)) : "",
    hour: seed.timeUnknown ? "" : String(h12),
    minute: seed.timeUnknown ? "" : String(mm).padStart(2, "0"),
    meridiem: (isPM ? "PM" : "AM") as "AM" | "PM",
    timeUnknown: !!seed.timeUnknown,
    place: seed.place,
    picked: {
      name: seed.place,
      country: "",
      latitude: seed.latitude,
      longitude: seed.longitude,
      timezone: seed.timezone,
    } as GeocodeResult,
  };
}

export function BirthForm({
  onSubmit,
  busy,
  isAuthed = false,
  showSample = false,
  onSignIn,
  title = "Birth Details",
  submitLabel = "Calculate Cosmic Blueprint",
  nameLabel = "Full Name",
  hideGuide = false,
  bare = false,
  seed = null,
}: Props) {
  const initial = seed ? parseSeedIntoFields(seed) : null;
  const [name, setName] = useState(initial?.name ?? "");
  const [month, setMonth] = useState(initial?.month ?? "");
  const [day, setDay] = useState(initial?.day ?? "");
  const [year, setYear] = useState(initial?.year ?? "");
  const [hour, setHour] = useState(initial?.hour ?? "");
  const [minute, setMinute] = useState(initial?.minute ?? "");
  const [meridiem, setMeridiem] = useState<"AM" | "PM">(initial?.meridiem ?? "AM");
  const [timeUnknown, setTimeUnknown] = useState(initial?.timeUnknown ?? false);
  const [place, setPlace] = useState(initial?.place ?? "");
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [picked, setPicked] = useState<GeocodeResult | null>(initial?.picked ?? null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!seed) return;
    const f = parseSeedIntoFields(seed);
    setName(f.name);
    setYear(f.year);
    setMonth(f.month);
    setDay(f.day);
    setHour(f.hour);
    setMinute(f.minute);
    setMeridiem(f.meridiem);
    setTimeUnknown(f.timeUnknown);
    setPlace(f.place);
    setPicked(f.picked);
    setResults([]);
    setError(null);
  }, [seed]);

  async function searchPlace() {
    if (!place.trim()) return;
    setSearching(true); setError(null);
    try {
      const r = await geocodePlace(place.trim());
      setResults(r);
      if (r.length === 0) setError("No matching place found.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function loadKyle() {
    setName(KYLE_MERRITT_INPUT.name);
    const [y, m, d] = KYLE_MERRITT_INPUT.date.split("-");
    setYear(y); setMonth(String(parseInt(m, 10))); setDay(String(parseInt(d, 10)));
    const [hh, mm] = KYLE_MERRITT_INPUT.time.split(":").map((v) => parseInt(v, 10));
    const isPM = hh >= 12;
    const h12 = ((hh + 11) % 12) + 1;
    setHour(String(h12));
    setMinute(String(mm).padStart(2, "0"));
    setMeridiem(isPM ? "PM" : "AM");
    setPlace(KYLE_MERRITT_INPUT.place);
    setPicked({
      name: "Cincinnati", country: "United States", admin1: "Ohio",
      latitude: KYLE_MERRITT_INPUT.latitude,
      longitude: KYLE_MERRITT_INPUT.longitude,
      timezone: KYLE_MERRITT_INPUT.timezone,
    });
    setResults([]);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const mN = parseInt(month, 10);
    const dN = parseInt(day, 10);
    const yN = parseInt(year, 10);
    const hN = timeUnknown ? 12 : parseInt(hour, 10);
    const minN = timeUnknown ? 0 : parseInt(minute, 10);
    if (!name.trim()) { setError("Please enter your full name."); return; }
    if (!mN || mN < 1 || mN > 12) { setError("Month must be between 1 and 12."); return; }
    if (!dN || dN < 1 || dN > 31) { setError("Day must be between 1 and 31."); return; }
    if (!yN || yN < 1800 || yN > 2400) { setError("Year must be between 1800 and 2400."); return; }
    if (!timeUnknown) {
      if (isNaN(hN) || hN < 1 || hN > 12) { setError("Hour must be between 1 and 12."); return; }
      if (isNaN(minN) || minN < 0 || minN > 59) { setError("Minutes must be between 0 and 59."); return; }
    }
    const date = `${yN}-${String(mN).padStart(2, "0")}-${String(dN).padStart(2, "0")}`;
    const h24 = timeUnknown ? 12 : (meridiem === "PM" ? (hN % 12) + 12 : hN % 12);
    const time = `${String(h24).padStart(2, "0")}:${String(minN).padStart(2, "0")}`;
    if (!picked) {
      setError("Search and select a birth location.");
      return;
    }
    try {
      const { timezoneAt, tzOffsetHoursFor } = await import("@/lib/astrology/timezone");
      const tz = picked.timezone || timezoneAt(picked.latitude, picked.longitude);
      const offset = tzOffsetHoursFor(`${date}T${time}`, tz);
      const input: BirthInput = {
        name: name.trim(),
        date, time,
        place: `${picked.name}${picked.admin1 ? ", " + picked.admin1 : ""}${picked.country ? ", " + picked.country : ""}`,
        latitude: picked.latitude,
        longitude: picked.longitude,
        timezone: tz,
        tzOffsetHours: offset,
        timeUnknown,
      };
      onSubmit(input);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const steps = [
    { label: "Name", done: name.trim().length > 0 },
    { label: "Date", done: !!month && !!day && year.length === 4 },
    { label: "Time", done: timeUnknown || (!!hour && !!minute) },
    { label: "Place", done: !!picked },
  ];
  const completed = steps.filter((s) => s.done).length;
  const pct = Math.round((completed / steps.length) * 100);
  const ready = completed === steps.length;

  return (
    <form
      onSubmit={submit}
      className={bare ? "space-y-5" : "glass rounded-2xl p-6 md:p-8 space-y-5 shadow-deep"}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl text-gradient-gold">{title}</h2>
        {showSample && (
          <button type="button" onClick={loadKyle}
            className="text-xs uppercase tracking-widest text-gold hover:underline">
            Load sample chart
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-widest text-muted-foreground">
          <span>{completed} of {steps.length} complete</span>
          <span className={ready ? "text-gold" : ""}>{pct}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-border/60 overflow-hidden">
          <div className="h-full rounded-full bg-gold transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {steps.map((s) => (
            <span key={s.label} className={s.done ? "text-gold" : ""}>
              {s.done ? "✓" : "○"} {s.label}
            </span>
          ))}
        </div>
      </div>

      {!isAuthed && (
        <div className="rounded-xl border border-gold/30 bg-gold/5 p-4 space-y-2">
          <p className="text-sm text-muted-foreground">
            <span className="text-gold font-medium">Free snapshot available.</span> Calculate your chart now.
            Sign in to save results and unlock the full report library.
          </p>
          {onSignIn && (
            <button type="button" onClick={onSignIn}
              className="text-xs uppercase tracking-widest px-4 py-2 rounded-md border border-gold/50 text-gold hover:bg-gold/10 transition">
              Sign in to save & unlock reports
            </button>
          )}
        </div>
      )}

      {!hideGuide && (
        <div className="rounded-xl border border-gold/20 bg-card/40 p-4 text-xs leading-relaxed text-muted-foreground space-y-1.5">
          <p className="text-gold uppercase tracking-widest text-[0.7rem]">How to fill this out</p>
          <p><span className="text-foreground">1. Name —</span> Enter the name you'd like on your chart.</p>
          <p><span className="text-foreground">2. Birth date —</span> Type the month (1–12), day (1–31), and full 4-digit year exactly as on your birth certificate.</p>
          <p><span className="text-foreground">3. Birth time —</span> Use the time on your birth certificate. Accuracy matters: even 10 minutes can shift your Ascendant and house cusps. Pick AM or PM.</p>
          <p><span className="text-foreground">4. Birthplace —</span> Type your city, then click <em>Search</em> and pick the matching location so we can resolve your latitude, longitude, and timezone automatically.</p>
          <p className="pt-1 text-muted-foreground/80">Once your chart appears, scroll down to view placements and aspects, then choose a report to generate.</p>
          <p className="pt-1 text-muted-foreground/80">Tip: if you are unsure of the birth time, use the checkbox under Birth Time — you can still get full planetary insight.</p>
        </div>
      )}

      <Field label={nameLabel}>
        <input value={name} onChange={(e) => setName(e.target.value)}
          className="cosmic-input" placeholder="e.g. Alex Rivera" />
      </Field>

      <Field label="Birth Date (Month / Day / Year)">
        <div className="grid grid-cols-3 gap-2">
          <input aria-label="Birth month" value={month} onChange={(e) => setMonth(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric" placeholder="MM" maxLength={2} className="cosmic-input text-center" />
          <input aria-label="Birth day" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric" placeholder="DD" maxLength={2} className="cosmic-input text-center" />
          <input aria-label="Birth year" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric" placeholder="YYYY" maxLength={4} className="cosmic-input text-center" />
        </div>
      </Field>

      <Field label="Birth Time (Hour / Minute / AM-PM)">
        <div className="grid grid-cols-[1fr_1fr_1.2fr] gap-2">
          <input aria-label="Birth hour" value={timeUnknown ? "" : hour} disabled={timeUnknown}
            onChange={(e) => setHour(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric" placeholder="HH" maxLength={2} className="cosmic-input text-center disabled:opacity-40" />
          <input aria-label="Birth minute" value={timeUnknown ? "" : minute} disabled={timeUnknown}
            onChange={(e) => setMinute(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric" placeholder="MM" maxLength={2} className="cosmic-input text-center disabled:opacity-40" />
          <select aria-label="Birth AM or PM" value={meridiem} disabled={timeUnknown}
            onChange={(e) => setMeridiem(e.target.value as "AM" | "PM")}
            className="cosmic-input text-center disabled:opacity-40">
            <option value="AM">AM</option>
            <option value="PM">PM</option>
          </select>
        </div>
        <label className="mt-3 flex items-start gap-3 cursor-pointer select-none rounded-lg border border-border/60 bg-card/40 px-3 py-2.5 hover:border-gold/40 transition">
          <input type="checkbox" checked={timeUnknown} onChange={(e) => setTimeUnknown(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-gold/50 accent-[var(--gold)]" />
          <span className="text-sm leading-relaxed">
            <span className="font-medium text-foreground">I don't know my exact birth time</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Check this if the time is unknown. We still calculate planets, signs, and aspects exactly,
              and use a solar-sign house frame so reports stay useful without guessing an Ascendant.
            </span>
          </span>
        </label>
        {timeUnknown && (
          <p className="mt-2 text-xs leading-relaxed text-gold/90">
            Solar chart mode is on. Ascendant, Midheaven, and house cusps will be marked as approximate in your reports.
          </p>
        )}
      </Field>

      <Field label="Birthplace">
        <div className="flex gap-2">
          <input aria-label="Birthplace" value={place} onChange={(e) => { setPlace(e.target.value); setPicked(null); }}
            placeholder="City, region, country" className="cosmic-input flex-1" />
          <button type="button" onClick={searchPlace} disabled={searching}
            className="px-4 rounded-lg bg-gold text-primary-foreground font-medium text-sm disabled:opacity-50">
            {searching ? "…" : "Search"}
          </button>
        </div>
        {results.length > 0 && !picked && (
          <ul className="mt-2 rounded-lg border border-border bg-card/80 divide-y divide-border max-h-48 overflow-y-auto">
            {results.map((r, i) => (
              <li key={i}>
                <button type="button" onClick={() => { setPicked(r); setResults([]); setPlace(`${r.name}, ${r.country}`); }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-secondary/60 transition">
                  <span className="text-foreground">{r.name}</span>
                  <span className="text-muted-foreground"> — {r.admin1 ? r.admin1 + ", " : ""}{r.country}</span>
                  <span className="text-xs text-muted-foreground/80 block">{r.latitude.toFixed(2)}°, {r.longitude.toFixed(2)}° · {r.timezone}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {picked && (
          <div className="mt-2 text-xs text-muted-foreground">
            <span className="text-gold">✓</span> {picked.latitude.toFixed(4)}°, {picked.longitude.toFixed(4)}° · {picked.timezone}
          </div>
        )}
      </Field>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <button type="submit" disabled={busy}
        className="w-full py-3 rounded-xl bg-gold text-primary-foreground font-display tracking-wider uppercase shadow-gold hover:opacity-95 transition disabled:opacity-50">
        {busy ? "Consulting the heavens…" : submitLabel}
      </button>

      <style>{`
        .cosmic-input {
          width: 100%;
          background: var(--input);
          border: 1px solid var(--color-border);
          border-radius: 0.5rem;
          padding: 0.6rem 0.85rem;
          color: var(--color-foreground);
          font-size: 0.95rem;
          outline: none;
          transition: border-color .15s, box-shadow .15s;
        }
        .cosmic-input:focus {
          border-color: var(--gold);
          box-shadow: 0 0 0 3px oklch(0.82 0.15 85 / 0.15);
        }
        .cosmic-input::-webkit-calendar-picker-indicator { filter: invert(0.85) sepia(0.5) saturate(3) hue-rotate(10deg); }
      `}</style>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs uppercase tracking-widest text-muted-foreground mb-1.5">{label}</span>
      {children}
    </label>
  );
}
