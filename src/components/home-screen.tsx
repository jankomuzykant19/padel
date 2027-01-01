"use client";

import {
  ArrowRight,
  History,
  Minus,
  Plus,
  Trophy,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, KeyboardEvent, useState } from "react";
import type { GameMode } from "@/lib/database";
import {
  getLastLineup,
  getRecentSessions,
  rememberLineup,
  useOnDevice,
} from "@/lib/device";
import { plural } from "@/lib/session";
import { createClient, ensureUser } from "@/lib/supabase/client";
import { generateAmericanoRounds } from "@/lib/tournament";

type View = "start" | "create" | "join";

type NewSession = {
  name: string;
  mode: GameMode;
  courts: number;
  cycles: number;
  points: number;
  byePoints: number | null;
  players: string[];
};

const POINTS = [16, 21, 24, 32];
const MAX_COURTS = 20;
const OFFLINE = "Coś poszło nie tak. Sprawdź połączenie i spróbuj ponownie.";

export function HomeScreen() {
  const router = useRouter();
  const onDevice = useOnDevice();
  const [view, setView] = useState<View>("start");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const recent = onDevice ? getRecentSessions() : [];

  function show(next: View) {
    setError("");
    setView(next);
    window.scrollTo(0, 0);
  }

  async function createSession(values: NewSession) {
    setLoading(true);
    setError("");

    try {
      const userId = await ensureUser();
      const supabase = createClient();
      const { data: session, error: sessionError } = await supabase
        .from("sessions")
        .insert({
          owner_id: userId,
          name: values.name,
          mode: values.mode,
          court_count: values.courts,
          cycle_count: values.cycles,
          points_per_match: values.points,
          bye_points: values.byePoints,
        })
        .select("id, pin")
        .single();
      if (sessionError) throw sessionError;

      const { error: playersError } = await supabase.from("players").insert(
        values.players.map((name, seed) => ({
          session_id: session.id,
          name,
          seed,
        })),
      );
      if (playersError) {
        await supabase.from("sessions").delete().eq("id", session.id);
        throw playersError;
      }

      rememberLineup(values.players);
      router.push(`/s/${session.pin}`);
    } catch {
      setError(OFFLINE);
      setLoading(false);
    }
  }

  async function joinSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pin = String(new FormData(event.currentTarget).get("pin"))
      .trim()
      .toUpperCase();
    setLoading(true);
    setError("");

    try {
      await ensureUser();
      const { error: joinError } = await createClient().rpc("join_session", {
        input_pin: pin,
      });
      if (joinError) {
        setError(
          joinError.message === "Session not found"
            ? "Nie ma rozgrywki z takim PIN-em."
            : OFFLINE,
        );
        setLoading(false);
        return;
      }
      router.push(`/s/${pin}`);
    } catch {
      setError(OFFLINE);
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col safe-y px-5 sm:max-w-2xl sm:px-8">
      <header className="flex items-center justify-between border-b border-ink/10 pb-5">
        <Link className="text-xl font-black uppercase tracking-[-0.06em]" href="/">
          Punto
        </Link>
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink/45">
          Padel sessions
        </span>
      </header>

      {view === "start" && (
        <section className="enter flex flex-1 flex-col justify-center py-12">
          <p className="mb-5 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-accent-strong">
            Americano / Mexicano
          </p>
          <h1 className="max-w-xl text-[clamp(3.2rem,14vw,6.6rem)] font-black uppercase leading-[0.82] tracking-[-0.075em]">
            Graj.
            <br />
            Licz.
            <br />
            Wygrywaj.
          </h1>
          <p className="mt-7 max-w-md text-base leading-7 text-ink/60">
            Losowanie, wyniki i ranking jednej sesji. Bez zakładania kont przez
            graczy.
          </p>

          {recent.length > 0 && (
            <nav aria-label="Ostatnie sesje" className="mt-9">
              <p className="field-label">Wróć do gry</p>
              <div className="grid gap-2">
                {recent.map(({ name, pin }) => (
                  <Link
                    className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-accent px-5 font-bold transition-transform active:scale-[0.98] not-first:bg-white/60"
                    href={`/s/${pin}`}
                    key={pin}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <History className="shrink-0" size={19} />
                      <span className="truncate">{name}</span>
                    </span>
                    <span className="font-mono text-xs tracking-wider">
                      {pin}
                    </span>
                  </Link>
                ))}
              </div>
            </nav>
          )}

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              className="group flex min-h-16 items-center justify-between rounded-2xl bg-ink px-5 text-left font-bold text-paper transition-transform active:scale-[0.98]"
              onClick={() => show("create")}
            >
              <span className="flex items-center gap-3">
                <Plus size={19} />
                Nowa sesja
              </span>
              <ArrowRight
                className="transition-transform group-hover:translate-x-1"
                size={19}
              />
            </button>
            <button
              className="flex min-h-16 items-center justify-between rounded-2xl border border-ink/15 px-5 text-left font-bold transition-colors hover:bg-white active:scale-[0.98]"
              onClick={() => show("join")}
            >
              <span className="flex items-center gap-3">
                <Users size={19} />
                Mam PIN
              </span>
              <ArrowRight size={19} />
            </button>
          </div>
        </section>
      )}

      {view === "create" && (
        <SessionForm
          error={error}
          loading={loading}
          onBack={() => show("start")}
          onCreate={createSession}
        />
      )}

      {view === "join" && (
        <section className="enter flex flex-1 flex-col justify-center py-12">
          <Trophy className="mb-6 text-accent-strong" size={30} />
          <h1 className="text-5xl font-black uppercase leading-none tracking-[-0.06em]">
            Dołącz do gry
          </h1>
          <form className="mt-10" onSubmit={joinSession}>
            <label className="field-label" htmlFor="pin">
              PIN sesji
            </label>
            <input
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              autoFocus
              className="pin-input"
              enterKeyHint="go"
              id="pin"
              maxLength={6}
              minLength={6}
              name="pin"
              placeholder="ABC234"
              required
              spellCheck={false}
            />
            {error && <p className="form-error">{error}</p>}
            <FormActions
              loading={loading}
              onBack={() => show("start")}
              submitLabel="Wejdź do sesji"
            />
          </form>
        </section>
      )}
    </main>
  );
}

function SessionForm({
  error,
  loading,
  onBack,
  onCreate,
}: {
  error: string;
  loading: boolean;
  onBack: () => void;
  onCreate: (values: NewSession) => void;
}) {
  const [mode, setMode] = useState<GameMode>("americano");
  const [players, setPlayers] = useState(["", "", "", ""]);
  const [wantedCourts, setCourts] = useState(1);
  const [cycles, setCycles] = useState(1);
  const [points, setPoints] = useState(16);
  const [customPoints, setCustomPoints] = useState(false);
  const [byeEnabled, setByeEnabled] = useState(false);
  const [wantedByePoints, setByePoints] = useState<number | null>(null);
  const [invalid, setInvalid] = useState("");
  const [lastLineup] = useState(getLastLineup);

  // Every court needs four players, so the line-up limits the courts.
  const maxCourts = Math.min(MAX_COURTS, Math.floor(players.length / 4));
  const courts = Math.min(wantedCourts, maxCourts);
  const byes = players.length - courts * 4;
  const byePoints = Math.min(wantedByePoints ?? Math.floor(points / 2), points);

  function setPlayer(index: number, name: string) {
    setPlayers(players.map((old, at) => (at === index ? name : old)));
  }

  // The keyboard's "next" key walks through the line-up instead of submitting.
  function focusNext(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = [
      ...event.currentTarget
        .closest("fieldset")!
        .querySelectorAll<HTMLInputElement>("input"),
    ];
    const next = inputs[inputs.indexOf(event.currentTarget) + 1];
    if (next) next.focus();
    else event.currentTarget.blur();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const names = players.map((name) => name.trim());
    const repeated = names.find(
      (name, index) =>
        names.findIndex(
          (other) => other.toLowerCase() === name.toLowerCase(),
        ) !== index,
    );
    if (names.some((name) => !name)) {
      setInvalid("Wpisz imiona wszystkich graczy albo usuń puste pola.");
      return;
    }
    if (repeated) {
      setInvalid(`Dwóch graczy ma to samo imię: ${repeated}. Dodaj np. inicjał.`);
      return;
    }

    setInvalid("");
    onCreate({
      name:
        String(new FormData(event.currentTarget).get("name")).trim() ||
        "Wieczorny padel",
      mode,
      courts,
      cycles: mode === "americano" ? cycles : 1,
      points,
      byePoints: byes > 0 && byeEnabled ? byePoints : null,
      players: names,
    });
  }

  return (
    <section className="enter py-9">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-accent-strong">
        Nowa sesja
      </p>
      <h1 className="mt-3 text-5xl font-black uppercase leading-none tracking-[-0.06em]">
        Ustaw grę
      </h1>

      <form className="mt-9 space-y-8" onSubmit={submit}>
        <div>
          <label className="field-label" htmlFor="name">
            Nazwa
          </label>
          <input
            autoComplete="off"
            className="text-input"
            defaultValue="Wieczorny padel"
            enterKeyHint="done"
            id="name"
            maxLength={80}
            name="name"
            required
          />
        </div>

        <Choice
          label="Format"
          name="mode"
          onChange={setMode}
          options={[
            { value: "americano", label: "Americano" },
            { value: "mexicano", label: "Mexicano" },
          ]}
          value={mode}
        >
          {mode === "americano"
            ? "Pary zmieniają się co rundę, a cały plan jest znany od początku."
            : "Pary co rundę układa tabela: 1. i 4. kontra 2. i 3. Grasz, ile chcesz."}
        </Choice>

        <fieldset>
          <div className="mb-3 flex items-end justify-between">
            <legend className="field-label mb-0">
              Gracze · {players.length}
            </legend>
            {lastLineup.length >= 4 && (
              <button
                className="-my-3 min-h-11 text-sm font-bold text-accent-strong"
                onClick={() => setPlayers(lastLineup)}
                type="button"
              >
                Ostatni skład ({lastLineup.length})
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {players.map((name, index) => (
              <div className="relative" key={index}>
                <input
                  aria-label={`Gracz ${index + 1}`}
                  autoCapitalize="words"
                  autoComplete="off"
                  autoCorrect="off"
                  className="text-input pr-12"
                  enterKeyHint={index === players.length - 1 ? "done" : "next"}
                  maxLength={60}
                  onChange={(event) => setPlayer(index, event.target.value)}
                  onKeyDown={focusNext}
                  placeholder={`Gracz ${index + 1}`}
                  spellCheck={false}
                  value={name}
                />
                {players.length > 4 && (
                  <button
                    aria-label={`Usuń gracza ${index + 1}`}
                    className="absolute inset-y-0 right-0 grid w-12 place-items-center text-ink/40"
                    onClick={() =>
                      setPlayers(players.filter((_, at) => at !== index))
                    }
                    type="button"
                  >
                    <X size={17} />
                  </button>
                )}
              </div>
            ))}
            <button
              className="flex min-h-13 items-center justify-center gap-2 rounded-[0.875rem] border border-dashed border-ink/25 font-bold text-ink/60 active:bg-white/60"
              onClick={() => setPlayers([...players, ""])}
              type="button"
            >
              <Plus size={17} /> Dodaj gracza
            </button>
          </div>
        </fieldset>

        <Choice
          label="Korty"
          name="courts"
          onChange={setCourts}
          options={Array.from({ length: Math.max(4, maxCourts) }, (_, index) => ({
            value: index + 1,
            label: String(index + 1),
            disabled: index + 1 > maxCourts,
          }))}
          value={courts}
        >
          {maxCourts < 4 &&
            `${maxCourts + 1}. kort odblokujesz od ${(maxCourts + 1) * 4} graczy. `}
          {byes > 0 &&
            `W każdej rundzie pauzuje ${plural(byes, "osoba", "osoby", "osób")}.`}
        </Choice>

        <Choice<number | "custom">
          label="Punkty w meczu"
          name="points"
          onChange={(value) => {
            setCustomPoints(value === "custom");
            if (value !== "custom") setPoints(value);
          }}
          options={[
            ...POINTS.map((value) => ({ value, label: String(value) })),
            { value: "custom", label: "Inna" },
          ]}
          value={customPoints ? "custom" : points}
        >
          {customPoints && (
            <Stepper
              label="Punkty w meczu"
              max={100}
              min={1}
              onChange={setPoints}
              value={points}
            />
          )}
        </Choice>

        {mode === "americano" && (
          <Choice
            label="Ile razy gracie cały plan"
            name="cycles"
            onChange={setCycles}
            options={[1, 2, 3, 4, 5].map((value) => ({
              value,
              label: `${value}×`,
            }))}
            value={cycles}
          >
            {describePlan(players.length, courts, cycles)}
          </Choice>
        )}

        {byes > 0 && (
          <div className="border-y border-ink/10 py-1">
            <label className="flex min-h-12 cursor-pointer items-center justify-between font-semibold">
              Punkty za pauzę
              <input
                checked={byeEnabled}
                className="toggle"
                onChange={(event) => setByeEnabled(event.target.checked)}
                type="checkbox"
              />
            </label>
            {byeEnabled && (
              <div className="pb-3">
                <Stepper
                  label="Punkty za pauzę"
                  max={points}
                  min={0}
                  onChange={setByePoints}
                  value={byePoints}
                />
              </div>
            )}
          </div>
        )}

        {(invalid || error) && (
          <p className="form-error" role="alert">
            {invalid || error}
          </p>
        )}
        <FormActions
          loading={loading}
          onBack={onBack}
          submitLabel="Utwórz sesję"
        />
      </form>
    </section>
  );
}

function describePlan(players: number, courts: number, cycles: number) {
  const rounds = generateAmericanoRounds(
    Array.from({ length: players }, (_, index) => ({
      id: String(index),
      name: "",
    })),
    { courts, cycles },
  );
  const matches = rounds.reduce((sum, round) => sum + round.matches.length, 0);
  return `Razem ${plural(rounds.length, "runda", "rundy", "rund")} i ${plural(matches, "mecz", "mecze", "meczów")}.`;
}

function Choice<T extends string | number>({
  children,
  label,
  name,
  onChange,
  options,
  value,
}: {
  children?: React.ReactNode;
  label: string;
  name: string;
  onChange: (value: T) => void;
  options: { value: T; label: string; disabled?: boolean }[];
  value: T;
}) {
  return (
    <fieldset>
      <legend className="field-label">{label}</legend>
      <div className="segmented">
        {options.map((option) => (
          <label key={option.value}>
            <input
              checked={option.value === value}
              disabled={option.disabled}
              name={name}
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      <div className="mt-2 text-sm leading-5 text-ink/60">{children}</div>
    </fieldset>
  );
}

function Stepper({
  label,
  max,
  min,
  onChange,
  value,
}: {
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  value: number;
}) {
  const button =
    "grid h-12 w-16 place-items-center rounded-xl bg-white text-ink transition-transform active:scale-90 disabled:opacity-35";

  return (
    <div
      aria-label={label}
      className="enter flex items-center justify-between rounded-2xl border border-ink/15 p-1"
      role="group"
    >
      <button
        aria-label="Mniej"
        className={button}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        type="button"
      >
        <Minus size={20} strokeWidth={2.5} />
      </button>
      <output className="text-sm text-ink/60">
        <b className="mr-1.5 font-mono text-2xl font-black tabular-nums text-ink">
          {value}
        </b>
        pkt
      </output>
      <button
        aria-label="Więcej"
        className={button}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        type="button"
      >
        <Plus size={20} strokeWidth={2.5} />
      </button>
    </div>
  );
}

function FormActions({
  loading,
  onBack,
  submitLabel,
}: {
  loading: boolean;
  onBack: () => void;
  submitLabel: string;
}) {
  return (
    <div className="mt-8 grid grid-cols-[auto_1fr] gap-3">
      <button
        className="min-h-14 rounded-2xl border border-ink/15 px-5 font-bold"
        onClick={onBack}
        type="button"
      >
        Wróć
      </button>
      <button
        className="min-h-14 rounded-2xl bg-ink px-5 font-bold text-paper disabled:opacity-50"
        disabled={loading}
        type="submit"
      >
        {loading ? "Chwila…" : submitLabel}
      </button>
    </div>
  );
}
