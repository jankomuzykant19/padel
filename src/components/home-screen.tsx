"use client";

import { ArrowRight, Plus, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { GameMode } from "@/lib/database";

type View = "start" | "create" | "join";

function getErrorMessage(reason: unknown, fallback: string) {
  if (
    typeof reason === "object" &&
    reason !== null &&
    "message" in reason &&
    typeof reason.message === "string"
  ) {
    return reason.message;
  }
  return fallback;
}

async function getUserId() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();

  if (data.user) {
    return { supabase, userId: data.user.id };
  }

  const { data: signedIn, error } = await supabase.auth.signInAnonymously();
  if (error || !signedIn.user) {
    throw error ?? new Error("Nie udało się rozpocząć sesji.");
  }

  return { supabase, userId: signedIn.user.id };
}

export function HomeScreen() {
  const router = useRouter();
  const [view, setView] = useState<View>("start");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const form = new FormData(event.currentTarget);
      const players = form
        .getAll("player")
        .map(String)
        .map((name) => name.trim())
        .filter(Boolean);

      if (players.length < 4) {
        throw new Error("Dodaj co najmniej 4 graczy.");
      }

      const { supabase, userId } = await getUserId();
      const { data: session, error: sessionError } = await supabase
        .from("sessions")
        .insert({
          owner_id: userId,
          name: String(form.get("name")).trim(),
          mode: String(form.get("mode")) as GameMode,
          court_count: Number(form.get("courts")),
          cycle_count: Number(form.get("cycles") || 1),
          points_per_match: Number(form.get("points")),
          bye_points: form.get("byeEnabled")
            ? Number(form.get("byePoints"))
            : null,
        })
        .select("id, pin")
        .single();

      if (sessionError || !session) {
        throw sessionError ?? new Error("Nie udało się utworzyć rozgrywki.");
      }

      const { error: playersError } = await supabase.from("players").insert(
        players.map((name, seed) => ({
          session_id: session.id,
          name,
          seed,
        })),
      );

      if (playersError) {
        await supabase.from("sessions").delete().eq("id", session.id);
        throw playersError;
      }

      router.push(`/s/${session.pin}`);
    } catch (reason) {
      setError(getErrorMessage(reason, "Wystąpił błąd."));
      setLoading(false);
    }
  }

  async function joinSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const form = new FormData(event.currentTarget);
      const pin = String(form.get("pin")).trim().toUpperCase();
      const { supabase } = await getUserId();
      const { error: joinError } = await supabase.rpc("join_session", {
        input_pin: pin,
      });

      if (joinError) {
        throw new Error("Nie znaleziono rozgrywki z takim PIN-em.");
      }

      router.push(`/s/${pin}`);
    } catch (reason) {
      setError(getErrorMessage(reason, "Wystąpił błąd."));
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-6 sm:max-w-2xl sm:px-8">
      <header className="flex items-center justify-between border-b border-ink/10 pb-5">
        <Link className="text-xl font-black uppercase tracking-[-0.06em]" href="/">
          Punto
        </Link>
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink/45">
          Padel sessions
        </span>
      </header>

      {view === "start" && (
        <section className="flex flex-1 flex-col justify-center py-12">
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

          <div className="mt-10 grid gap-3 sm:grid-cols-2">
            <button
              className="group flex min-h-16 items-center justify-between rounded-2xl bg-ink px-5 text-left font-bold text-paper transition-transform active:scale-[0.98]"
              onClick={() => setView("create")}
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
              onClick={() => setView("join")}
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
          onBack={() => setView("start")}
          onSubmit={createSession}
        />
      )}

      {view === "join" && (
        <section className="flex flex-1 flex-col justify-center py-12">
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
              className="pin-input"
              id="pin"
              maxLength={6}
              minLength={6}
              name="pin"
              placeholder="ABC234"
              required
            />
            {error && <p className="form-error">{error}</p>}
            <FormActions
              loading={loading}
              onBack={() => setView("start")}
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
  onSubmit,
}: {
  error: string;
  loading: boolean;
  onBack: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [playerCount, setPlayerCount] = useState(4);
  const [byeEnabled, setByeEnabled] = useState(false);
  const [mode, setMode] = useState<GameMode>("americano");

  return (
    <section className="py-9">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-accent-strong">
        Nowa sesja
      </p>
      <h1 className="mt-3 text-5xl font-black uppercase leading-none tracking-[-0.06em]">
        Ustaw grę
      </h1>

      <form className="mt-10 space-y-8" onSubmit={onSubmit}>
        <div>
          <label className="field-label" htmlFor="name">
            Nazwa
          </label>
          <input
            className="text-input"
            defaultValue="Wieczorny padel"
            id="name"
            maxLength={80}
            name="name"
            required
          />
        </div>

        <fieldset>
          <legend className="field-label">Format</legend>
          <div className="segmented">
            <label>
              <input
                checked={mode === "americano"}
                name="mode"
                onChange={() => setMode("americano")}
                type="radio"
                value="americano"
              />
              <span>Americano</span>
            </label>
            <label>
              <input
                checked={mode === "mexicano"}
                name="mode"
                onChange={() => setMode("mexicano")}
                type="radio"
                value="mexicano"
              />
              <span>Mexicano</span>
            </label>
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Korty" max={20} min={1} name="courts" value={1} />
          <NumberField label="Punkty / mecz" max={100} min={1} name="points" value={16} />
        </div>

        {mode === "americano" && (
          <div>
            <NumberField
              label="Cykle (1 = pełna runda, 2 = +rewanż)"
              max={5}
              min={1}
              name="cycles"
              value={1}
            />
          </div>
        )}

        <div>
          <label className="flex min-h-12 cursor-pointer items-center justify-between border-y border-ink/10 py-3 font-semibold">
            Punkty za pauzę
            <input
              className="toggle"
              name="byeEnabled"
              onChange={(event) => setByeEnabled(event.target.checked)}
              type="checkbox"
            />
          </label>
          {byeEnabled && (
            <div className="mt-3">
              <NumberField
                label="Liczba punktów za pauzę"
                max={100}
                min={0}
                name="byePoints"
                value={8}
              />
            </div>
          )}
        </div>

        <fieldset>
          <div className="mb-3 flex items-end justify-between">
            <legend className="field-label mb-0">Gracze</legend>
            <button
              className="text-sm font-bold text-accent-strong"
              onClick={() => setPlayerCount((count) => count + 1)}
              type="button"
            >
              + Dodaj
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: playerCount }, (_, index) => (
              <input
                aria-label={`Gracz ${index + 1}`}
                className="text-input"
                key={index}
                name="player"
                placeholder={`Gracz ${index + 1}`}
                required
              />
            ))}
          </div>
        </fieldset>

        {error && <p className="form-error">{error}</p>}
        <FormActions
          loading={loading}
          onBack={onBack}
          submitLabel="Utwórz sesję"
        />
      </form>
    </section>
  );
}

function NumberField({
  label,
  max,
  min,
  name,
  value,
}: {
  label: string;
  max: number;
  min: number;
  name: string;
  value: number;
}) {
  return (
    <label>
      <span className="field-label">{label}</span>
      <input
        className="text-input font-mono"
        defaultValue={value}
        max={max}
        min={min}
        name={name}
        required
        type="number"
      />
    </label>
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
