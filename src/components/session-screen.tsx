"use client";

import {
  ArrowLeft,
  Check,
  Flag,
  LoaderCircle,
  Medal,
  Pencil,
  Radio,
  RotateCcw,
  Share,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Finale } from "@/components/finale";
import { Ranking, RoundSummary, ScoreSheet } from "@/components/sheets";
import type { SessionMatch, SessionRound } from "@/lib/database";
import { forgetSession, rememberSession, share } from "@/lib/device";
import {
  getCurrentRound,
  isRoundDone,
  isSessionOver,
  plural,
  rankPlayers,
  roundByes,
  roundMatches,
  type SessionData,
  toTournamentPlayers,
  toTournamentRounds,
} from "@/lib/session";
import { createClient, ensureUser } from "@/lib/supabase/client";
import {
  calculateStandings,
  generateAmericanoRounds,
  generateMexicanoRound,
  type Player,
  type Round,
  type Standing,
} from "@/lib/tournament";

type Tab = "round" | "table" | "players";

const NOT_FOUND = "Nie ma rozgrywki z takim PIN-em.";
const OFFLINE = "Coś poszło nie tak. Sprawdź połączenie i spróbuj ponownie.";

export function SessionScreen({ pin }: { pin: string }) {
  const [data, setData] = useState<SessionData | null>(null);
  const [tab, setTab] = useState<Tab>("round");
  const [error, setError] = useState("");
  const [summaryId, setSummaryId] = useState<string | null>(null);
  const [finaleClosed, setFinaleClosed] = useState(false);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const userId = useRef<string | null>(null);
  const requests = useRef({ sent: 0, applied: 0 });
  const doneRounds = useRef<Set<string> | null>(null);
  const sessionId = data?.session.id;

  const loadSession = useCallback(async () => {
    const request = ++requests.current.sent;

    try {
      const supabase = createClient();
      if (!userId.current) {
        const id = await ensureUser();
        const { error: joinError } = await supabase.rpc("join_session", {
          input_pin: pin,
        });
        if (joinError?.message === "Session not found") {
          forgetSession(pin);
          setError(NOT_FOUND);
          return;
        }
        if (joinError) throw joinError;
        userId.current = id;
      }

      // One request, so rounds and scores always come from the same moment.
      const { data: row, error: loadError } = await supabase
        .from("sessions")
        .select("*, players(*), rounds(*), matches(*), round_byes(*)")
        .eq("pin", pin)
        .order("seed", { referencedTable: "players" })
        .order("number", { referencedTable: "rounds" })
        .order("court", { referencedTable: "matches" })
        .single();
      if (loadError) throw loadError;
      if (request < requests.current.applied) return;
      requests.current.applied = request;

      const { players, rounds, matches, round_byes: byes, ...session } = row;
      const next: SessionData = {
        session,
        players,
        rounds,
        matches,
        byes,
        isOwner: session.owner_id === userId.current,
      };

      // Announce a round that was completed since the previous load, no matter
      // whose phone the last score came from.
      const done = next.rounds.filter((round) => isRoundDone(next, round));
      const justDone = done.findLast(
        ({ id }) => doneRounds.current && !doneRounds.current.has(id),
      );
      doneRounds.current = new Set(done.map(({ id }) => id));
      if (isSessionOver(next)) setSummaryId(null);
      else if (justDone) setSummaryId(justDone.id);

      rememberSession({ pin, name: session.name });
      setData(next);
      setError("");
    } catch {
      setError(OFFLINE);
    }
  }, [pin]);

  useEffect(() => {
    // Browser auth is required before session data can be loaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!sessionId) return;

    // Starting a session fires one event per match: reload once for all.
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadSession(), 150);
    };
    // Phones suspend a hidden web app together with its socket, so events sent
    // while the screen was off are lost.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };

    const supabase = createClient();
    const changes = (table: string, filter: string) =>
      ({ event: "*", schema: "public", table, filter }) as const;
    const channel = supabase
      .channel(`session-${sessionId}`)
      .on(
        "postgres_changes",
        changes("matches", `session_id=eq.${sessionId}`),
        refresh,
      )
      .on(
        "postgres_changes",
        changes("round_byes", `session_id=eq.${sessionId}`),
        refresh,
      )
      .on(
        "postgres_changes",
        changes("sessions", `id=eq.${sessionId}`),
        refresh,
      )
      .subscribe();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      void supabase.removeChannel(channel);
    };
  }, [sessionId, loadSession]);

  if (!data) {
    return (
      <main className="grid min-h-dvh place-items-center px-5 text-center">
        {error ? (
          <div>
            <p className="mx-auto max-w-xs text-lg font-bold" role="alert">
              {error}
            </p>
            {error !== NOT_FOUND && (
              <button
                className="primary-button mt-6"
                onClick={() => void loadSession()}
                type="button"
              >
                Spróbuj ponownie
              </button>
            )}
            <Link
              className="mt-3 inline-flex min-h-11 items-center font-bold underline"
              href="/"
            >
              Wróć na start
            </Link>
          </div>
        ) : (
          <LoaderCircle className="animate-spin" aria-label="Ładowanie" />
        )}
      </main>
    );
  }

  const session = data;
  const over = isSessionOver(session);
  const summaryRound = session.rounds.find(({ id }) => id === summaryId);
  const names = new Map(session.players.map(({ id, name }) => [id, name]));

  async function run(action: () => Promise<void>) {
    setWorking(true);
    setActionError("");
    try {
      await action();
    } catch {
      setActionError(OFFLINE);
    }
    // Also after a failure: another phone may have been faster.
    await loadSession();
    setWorking(false);
  }

  async function updateStatus(status: "active" | "finished") {
    const { error: updateError } = await createClient()
      .from("sessions")
      .update({ status })
      .eq("id", session.session.id);
    if (updateError) throw updateError;
  }

  const start = () =>
    run(async () => {
      await persistRounds(session, createFirstRounds(session));
      await updateStatus("active");
    });

  const drawNextRound = () =>
    run(async () => {
      const players = toTournamentPlayers(session.players);
      const standings = calculateStandings(
        players,
        toTournamentRounds(session),
        {
          pointsPerMatch: session.session.points_per_match,
          byePoints: session.session.bye_points ?? 0,
        },
      );
      await persistRounds(session, [
        generateMexicanoRound(players, standings, {
          courts: session.session.court_count,
        }),
      ]);
      setSummaryId(null);
    });

  const finish = () => {
    if (!window.confirm("Zakończyć grę i pokazać podium?")) return;
    setFinaleClosed(false);
    void run(() => updateStatus("finished"));
  };

  const resume = () =>
    run(async () => {
      await updateStatus("active");
      setFinaleClosed(false);
    });

  async function saveScore(match: SessionMatch, a: number, b: number) {
    try {
      const { error: saveError } = await createClient().rpc("set_match_score", {
        target_match_id: match.id,
        input_score_a: a,
        input_score_b: b,
      });
      if (saveError) return false;
    } catch {
      return false;
    }
    await loadSession();
    return true;
  }

  function openTab(next: Tab) {
    setTab(next);
    window.scrollTo(0, 0);
  }

  return (
    <main className="safe-y mx-auto min-h-dvh w-full max-w-2xl px-5 !pb-32 sm:px-8">
      <SessionHeader data={data} pin={pin} />
      {error && (
        <div
          className="mt-4 flex items-center gap-3 rounded-2xl bg-ink px-4 py-2 text-sm text-paper"
          role="status"
        >
          <WifiOff className="shrink-0" size={18} />
          <span className="flex-1">Brak połączenia. Widzisz ostatnie dane.</span>
          <button
            className="min-h-11 font-bold text-accent"
            onClick={() => void loadSession()}
            type="button"
          >
            Odśwież
          </button>
        </div>
      )}

      {tab === "round" &&
        (data.rounds.length ? (
          <RoundView
            actionError={actionError}
            data={data}
            names={names}
            onDraw={drawNextRound}
            onFinish={finish}
            onResume={resume}
            onSave={saveScore}
            onShowFinale={() => setFinaleClosed(false)}
            over={over}
            working={working}
          />
        ) : (
          <Lobby
            actionError={actionError}
            data={data}
            onStart={start}
            working={working}
          />
        ))}
      {tab === "table" && (
        <section className="enter py-6">
          <h2 className="mb-5 text-3xl font-black uppercase tracking-[-0.05em]">
            Tabela
          </h2>
          <Ranking rows={rankPlayers(data)} />
        </section>
      )}
      {tab === "players" && <PlayersView data={data} />}

      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto grid max-w-2xl grid-cols-3 border-t border-ink/10 bg-paper/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
        <TabButton
          active={tab === "round"}
          icon={<Radio size={19} />}
          label="Runda"
          onClick={() => openTab("round")}
        />
        <TabButton
          active={tab === "table"}
          icon={<Medal size={19} />}
          label="Tabela"
          onClick={() => openTab("table")}
        />
        <TabButton
          active={tab === "players"}
          icon={<Users size={19} />}
          label="Gracze"
          onClick={() => openTab("players")}
        />
      </nav>

      {summaryRound && !over && (
        <RoundSummary
          data={data}
          key={summaryRound.id}
          names={names}
          onClose={() => {
            setSummaryId(null);
            openTab("round");
          }}
          onDraw={drawNextRound}
          round={summaryRound}
          working={working}
        />
      )}
      {over && !finaleClosed && (
        <Finale data={data} onClose={() => setFinaleClosed(true)} />
      )}
    </main>
  );
}

function SessionHeader({ data, pin }: { data: SessionData; pin: string }) {
  const [copied, setCopied] = useState(false);

  async function invite() {
    const result = await share({
      title: data.session.name,
      text: `${data.session.name}, PIN: ${pin}`,
      url: window.location.href,
    });
    if (result !== "copied") return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <header className="flex items-center gap-2 border-b border-ink/10 pb-3">
      <Link
        aria-label="Strona główna"
        className="-ml-3 grid size-11 shrink-0 place-items-center"
        href="/"
      >
        <ArrowLeft size={21} />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-black leading-6 tracking-[-0.03em]">
          {data.session.name}
        </h1>
        <p className="text-xs text-ink/60">
          {data.session.mode === "americano" ? "Americano" : "Mexicano"}, mecz do{" "}
          {data.session.points_per_match} pkt
        </p>
      </div>
      <button
        aria-label={copied ? "Skopiowano link" : `Udostępnij sesję, PIN ${pin}`}
        className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-ink/15 px-4 font-mono text-xs font-bold tracking-wider active:bg-white"
        onClick={invite}
        type="button"
      >
        {copied ? <Check size={15} /> : <Share size={15} />}
        {pin}
      </button>
    </header>
  );
}

async function persistRounds(data: SessionData, rounds: Round[]) {
  const supabase = createClient();
  const { data: insertedRounds, error: roundsError } = await supabase
    .from("rounds")
    .insert(
      rounds.map((round, index) => ({
        session_id: data.session.id,
        number: round.number,
        status: index === 0 ? "active" : "pending",
      })),
    )
    .select("id, number");

  if (roundsError || !insertedRounds) {
    throw roundsError ?? new Error("Nie udało się utworzyć rund.");
  }

  const roundIds = new Map(
    insertedRounds.map((round) => [round.number, round.id]),
  );
  const matches = rounds.flatMap((round) =>
    round.matches.map((match) => ({
      session_id: data.session.id,
      round_id: roundIds.get(round.number)!,
      court: match.court,
      team_a_player_1: match.team1[0],
      team_a_player_2: match.team1[1],
      team_b_player_1: match.team2[0],
      team_b_player_2: match.team2[1],
    })),
  );
  const byes = rounds.flatMap((round) =>
    round.byePlayerIds.map((playerId) => ({
      session_id: data.session.id,
      round_id: roundIds.get(round.number)!,
      player_id: playerId,
    })),
  );
  const [matchesResult, byesResult] = await Promise.all([
    supabase.from("matches").insert(matches),
    byes.length
      ? supabase.from("round_byes").insert(byes)
      : Promise.resolve({ error: null }),
  ]);

  if (matchesResult.error || byesResult.error) {
    await supabase
      .from("rounds")
      .delete()
      .in(
        "id",
        insertedRounds.map((round) => round.id),
      );
    throw matchesResult.error ?? byesResult.error;
  }
}

function shuffledPlayers(players: Player[]): Player[] {
  const result = [...players];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    const target = values[0] % (index + 1);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function createFirstRounds(data: SessionData): Round[] {
  const players = toTournamentPlayers(data.players);
  const courts = data.session.court_count;

  if (data.session.mode === "americano") {
    return generateAmericanoRounds(players, {
      courts,
      cycles: data.session.cycle_count ?? 1,
    });
  }

  const randomized = shuffledPlayers(players);
  const standings: Standing[] = randomized.map((player, index) => ({
    playerId: player.id,
    position: index + 1,
    played: 0,
    wins: 0,
    points: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    pointDifference: 0,
    byes: 0,
  }));
  return [generateMexicanoRound(randomized, standings, { courts })];
}

function Lobby({
  actionError,
  data,
  onStart,
  working,
}: {
  actionError: string;
  data: SessionData;
  onStart: () => void;
  working: boolean;
}) {
  return (
    <section className="enter py-10">
      <h2 className="text-4xl font-black uppercase leading-none tracking-[-0.05em]">
        {plural(data.players.length, "gracz", "gracze", "graczy")} na start
      </h2>
      <p className="mt-4 max-w-sm leading-6 text-ink/60">
        {data.isOwner
          ? "Wyślij PIN pozostałym, żeby mogli śledzić grę i wpisywać wyniki na swoich telefonach."
          : "Plan gry pojawi się tutaj, gdy organizator rozpocznie."}
      </p>
      <ul className="mt-7 flex flex-wrap gap-2">
        {data.players.map(({ id, name }) => (
          <li
            className="max-w-full truncate rounded-full border border-ink/12 bg-white/60 px-4 py-2 font-bold"
            key={id}
          >
            {name}
          </li>
        ))}
      </ul>
      {data.isOwner && (
        <button
          className="primary-button mt-9"
          disabled={working}
          onClick={onStart}
          type="button"
        >
          {working ? "Układam plan…" : "Rozpocznij grę"}
        </button>
      )}
      {actionError && (
        <p className="form-error mt-5" role="alert">
          {actionError}
        </p>
      )}
    </section>
  );
}

function RoundView({
  actionError,
  data,
  names,
  onDraw,
  onFinish,
  onResume,
  onSave,
  onShowFinale,
  over,
  working,
}: {
  actionError: string;
  data: SessionData;
  names: Map<string, string>;
  onDraw: () => void;
  onFinish: () => void;
  onResume: () => void;
  onSave: (match: SessionMatch, a: number, b: number) => Promise<boolean>;
  onShowFinale: () => void;
  over: boolean;
  working: boolean;
}) {
  // null follows the game: whichever round is being played right now.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [editedId, setEditedId] = useState<string | null>(null);
  const current = getCurrentRound(data)!;
  const round = data.rounds.find(({ id }) => id === pickedId) ?? current;
  const matches = roundMatches(data, round);
  const byes = roundByes(data, round);
  const edited = data.matches.find(({ id }) => id === editedId);
  const isMexicano = data.session.mode === "mexicano";
  const isPast = round.number < current.number;
  const isFuture = round.number > current.number;
  const scored = matches.filter(({ status }) => status === "finished").length;

  // A new round starts at the top, wherever the previous one was scrolled to.
  // Braces matter: newer browsers return a promise here, React wants a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [round.id]);

  return (
    <section className="enter py-5">
      <RoundStrip
        current={current}
        data={data}
        onPick={(id) => setPickedId(id === current.id ? null : id)}
        selected={round}
      />

      <div className="enter" key={round.id}>
        <div className="mb-4 mt-5 flex items-baseline justify-between">
          <h2 className="text-4xl font-black uppercase tracking-[-0.055em]">
            Runda {round.number}
            {!isMexicano && (
              <span className="text-ink/35">/{data.rounds.length}</span>
            )}
          </h2>
          <span className="text-sm font-bold text-ink/60">
            {isFuture
              ? "Jeszcze przed wami"
              : `Wyniki ${scored} z ${matches.length}`}
          </span>
        </div>

        {isPast && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-ink/12 px-4 py-2 text-sm leading-5 text-ink/70">
            <p className="flex-1 py-1">
              Dotknij meczu, żeby poprawić wynik. Tabela przeliczy się sama
              {isMexicano ? ", ale ułożone już pary zostaną." : "."}
            </p>
            <button
              className="min-h-11 shrink-0 font-bold text-accent-strong"
              onClick={() => setPickedId(null)}
              type="button"
            >
              Runda {current.number}
            </button>
          </div>
        )}

        <div className="space-y-3">
          {matches.map((match) => (
            <MatchCard
              disabled={isFuture}
              key={match.id}
              match={match}
              names={names}
              onEdit={() => setEditedId(match.id)}
            />
          ))}
        </div>
        {byes.length > 0 && (
          <p className="mt-4 text-sm text-ink/60">
            Pauza:{" "}
            <b className="text-ink">
              {byes.map((id) => names.get(id)).join(", ")}
            </b>
          </p>
        )}
      </div>

      <div className="mt-7 space-y-2">
        {over ? (
          <>
            <button
              className="primary-button"
              onClick={onShowFinale}
              type="button"
            >
              <Trophy size={19} /> Pokaż podium
            </button>
            {data.isOwner && data.session.status === "finished" && (
              <SecondaryButton disabled={working} onClick={onResume}>
                <RotateCcw size={17} /> Wznów grę
              </SecondaryButton>
            )}
          </>
        ) : (
          data.isOwner && (
            <>
              {isMexicano && isRoundDone(data, current) && (
                <button
                  className="primary-button"
                  disabled={working}
                  onClick={onDraw}
                  type="button"
                >
                  {working
                    ? "Układam rundę…"
                    : `Ułóż rundę ${current.number + 1}`}
                </button>
              )}
              {data.matches.some(({ status }) => status === "finished") && (
                <SecondaryButton disabled={working} onClick={onFinish}>
                  <Flag size={17} />
                  {isMexicano ? "Zakończ grę" : "Zakończ wcześniej"}
                </SecondaryButton>
              )}
            </>
          )
        )}
        {actionError && (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        )}
      </div>

      {edited && (
        <ScoreSheet
          key={edited.id}
          match={edited}
          names={names}
          onClose={() => setEditedId(null)}
          onSave={onSave}
          points={data.session.points_per_match}
        />
      )}
    </section>
  );
}

function SecondaryButton({
  children,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl font-bold text-ink/70 disabled:opacity-50"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function RoundStrip({
  current,
  data,
  onPick,
  selected,
}: {
  current: SessionRound;
  data: SessionData;
  onPick: (id: string) => void;
  selected: SessionRound;
}) {
  const strip = useRef<HTMLElement>(null);

  useEffect(() => {
    const active = strip.current?.querySelector<HTMLElement>("[aria-current]");
    if (!strip.current || !active) return;
    strip.current.scrollTo({
      left:
        active.offsetLeft -
        (strip.current.clientWidth - active.clientWidth) / 2,
      behavior: "smooth",
    });
  }, [selected.id]);

  if (data.rounds.length < 2) return null;

  return (
    <nav
      aria-label="Rundy"
      className="relative -mx-5 flex gap-1.5 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:-mx-8 sm:px-8"
      ref={strip}
    >
      {data.rounds.map((round) => {
        const done = isRoundDone(data, round);
        const playing = round.id === current.id && !done;
        return (
          <button
            aria-current={round.id === selected.id ? "true" : undefined}
            aria-label={`Runda ${round.number}${done ? ", zakończona" : playing ? ", trwa" : ""}`}
            className={`flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl px-3 font-mono text-sm font-bold aria-[current]:bg-ink aria-[current]:text-paper ${
              playing
                ? "bg-accent"
                : done
                  ? "bg-white/70"
                  : "border border-ink/15 text-ink/60"
            }`}
            key={round.id}
            onClick={() => onPick(round.id)}
            type="button"
          >
            {round.number}
            {done && <Check aria-hidden size={13} strokeWidth={3} />}
          </button>
        );
      })}
    </nav>
  );
}

function MatchCard({
  disabled,
  match,
  names,
  onEdit,
}: {
  disabled: boolean;
  match: SessionMatch;
  names: Map<string, string>;
  onEdit: () => void;
}) {
  const finished = match.status === "finished";
  const teams = [
    {
      players: [match.team_a_player_1, match.team_a_player_2],
      score: match.score_a,
      won: finished && match.score_a! > match.score_b!,
    },
    {
      players: [match.team_b_player_1, match.team_b_player_2],
      score: match.score_b,
      won: finished && match.score_b! > match.score_a!,
    },
  ];

  return (
    <button
      className="block w-full rounded-2xl border border-ink/12 bg-white/60 p-4 text-left transition-transform enabled:active:scale-[0.985]"
      disabled={disabled}
      onClick={onEdit}
      type="button"
    >
      <span className="flex items-center justify-between text-sm font-bold">
        <span className="text-ink/60">Kort {match.court}</span>
        {!disabled && (
          <span
            className={`flex items-center gap-1.5 ${finished ? "text-ink/60" : "text-accent-strong"}`}
          >
            <Pencil aria-hidden size={14} />
            {finished ? "Popraw" : "Wpisz wynik"}
          </span>
        )}
      </span>
      {teams.map(({ players, score, won }, index) => (
        <span
          className={`flex items-center justify-between gap-3 ${index ? "mt-3 border-t border-dashed border-ink/20 pt-3" : "mt-3"}`}
          key={index}
        >
          <span className="min-w-0">
            {players.map((id) => (
              <span className="block truncate font-bold leading-6" key={id}>
                {names.get(id) ?? "—"}
              </span>
            ))}
          </span>
          <span
            className={`score-pop grid h-13 w-15 shrink-0 place-items-center rounded-xl font-mono text-2xl font-black tabular-nums ${
              won ? "bg-accent" : finished ? "bg-ink/6" : "border border-dashed border-ink/25 text-ink/35"
            }`}
            key={score}
          >
            {score ?? "–"}
          </span>
        </span>
      ))}
    </button>
  );
}

function PlayersView({ data }: { data: SessionData }) {
  return (
    <section className="enter py-6">
      <h2 className="text-3xl font-black uppercase tracking-[-0.05em]">
        Gracze
      </h2>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {data.players.map((player, index) => (
          <div
            className="flex min-h-14 items-center gap-4 rounded-xl border border-ink/10 bg-white/45 px-4"
            key={player.id}
          >
            <span className="font-mono text-sm font-bold text-ink/60">
              {index + 1}
            </span>
            <span className="min-w-0 truncate font-bold">{player.name}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function TabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold ${
        active ? "bg-ink text-paper" : "text-ink/60"
      }`}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      type="button"
    >
      {icon}
      {label}
    </button>
  );
}
