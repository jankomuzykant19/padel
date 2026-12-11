"use client";

import {
  ArrowLeft,
  Check,
  Clipboard,
  LoaderCircle,
  Medal,
  Radio,
  Users,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type {
  RoundBye,
  Session,
  SessionMatch,
  SessionPlayer,
  SessionRound,
} from "@/lib/database";
import { createClient } from "@/lib/supabase/client";
import {
  calculateStandings,
  generateAmericanoRounds,
  generateMexicanoRound,
  type Player,
  type Round,
  type Standing,
} from "@/lib/tournament";

type SessionData = {
  session: Session;
  players: SessionPlayer[];
  rounds: SessionRound[];
  matches: SessionMatch[];
  byes: RoundBye[];
  isOwner: boolean;
};

type Tab = "round" | "table" | "players";

export function SessionScreen({ pin }: { pin: string }) {
  const [data, setData] = useState<SessionData | null>(null);
  const [tab, setTab] = useState<Tab>("round");
  const [error, setError] = useState("");
  const sessionId = data?.session.id;

  const loadSession = useCallback(async () => {
    try {
      const supabase = createClient();
      let {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        const { data: signedIn, error: signInError } =
          await supabase.auth.signInAnonymously();
        if (signInError || !signedIn.user) {
          throw signInError;
        }
        user = signedIn.user;
      }

      const { error: joinError } = await supabase.rpc("join_session", {
        input_pin: pin,
      });
      if (joinError) {
        throw new Error("Nie znaleziono tej sesji.");
      }

      const { data: session, error: sessionError } = await supabase
        .from("sessions")
        .select("*")
        .eq("pin", pin)
        .single();
      if (sessionError || !session) {
        throw sessionError;
      }

      const [playersResult, roundsResult, matchesResult, byesResult] =
        await Promise.all([
        supabase
          .from("players")
          .select("*")
          .eq("session_id", session.id)
          .order("seed"),
        supabase
          .from("rounds")
          .select("*")
          .eq("session_id", session.id)
          .order("number"),
        supabase
          .from("matches")
          .select("*")
          .eq("session_id", session.id)
          .order("court"),
        supabase
          .from("round_byes")
          .select("*")
          .eq("session_id", session.id),
      ]);

      if (
        playersResult.error ||
        roundsResult.error ||
        matchesResult.error ||
        byesResult.error
      ) {
        throw (
          playersResult.error ??
          roundsResult.error ??
          matchesResult.error ??
          byesResult.error
        );
      }

      setData({
        session,
        players: playersResult.data,
        rounds: roundsResult.data,
        matches: matchesResult.data,
        byes: byesResult.data,
        isOwner: session.owner_id === user.id,
      });
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Wystąpił błąd.");
    }
  }, [pin]);

  useEffect(() => {
    // Browser auth is required before session data can be loaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!sessionId) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`session-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "matches",
          filter: `session_id=eq.${sessionId}`,
        },
        () => void loadSession(),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [sessionId, loadSession]);

  if (error) {
    return (
      <main className="grid min-h-dvh place-items-center px-5 text-center">
        <div>
          <p className="font-mono text-sm font-bold uppercase text-red-700">
            {error}
          </p>
          <Link className="mt-6 inline-flex font-bold underline" href="/">
            Wróć na start
          </Link>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <LoaderCircle className="animate-spin" aria-label="Ładowanie" />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-5 pb-28 pt-5 sm:px-8">
      <SessionHeader data={data} pin={pin} />

      {tab === "round" && (
        <RoundView data={data} onRefresh={loadSession} />
      )}
      {tab === "table" && <StandingsView data={data} />}
      {tab === "players" && <PlayersView data={data} />}

      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto grid max-w-2xl grid-cols-3 border-t border-ink/10 bg-paper/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
        <TabButton
          active={tab === "round"}
          icon={<Radio size={19} />}
          label="Runda"
          onClick={() => setTab("round")}
        />
        <TabButton
          active={tab === "table"}
          icon={<Medal size={19} />}
          label="Tabela"
          onClick={() => setTab("table")}
        />
        <TabButton
          active={tab === "players"}
          icon={<Users size={19} />}
          label="Gracze"
          onClick={() => setTab("players")}
        />
      </nav>
    </main>
  );
}

function SessionHeader({ data, pin }: { data: SessionData; pin: string }) {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <header className="border-b border-ink/10 pb-5">
      <div className="flex items-center justify-between">
        <Link aria-label="Strona główna" href="/">
          <ArrowLeft size={21} />
        </Link>
        <button
          className="flex min-h-11 items-center gap-2 rounded-full border border-ink/15 px-4 font-mono text-xs font-bold tracking-wider"
          onClick={copyLink}
        >
          {copied ? <Check size={15} /> : <Clipboard size={15} />}
          {pin}
        </button>
      </div>
      <p className="mt-8 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent-strong">
        {data.session.mode} · {data.session.points_per_match} pkt
        {data.session.mode === "americano" && data.session.cycle_count > 1
          ? ` · ${data.session.cycle_count} cykle`
          : ""}
      </p>
      <h1 className="mt-2 text-4xl font-black uppercase leading-none tracking-[-0.055em]">
        {data.session.name}
      </h1>
    </header>
  );
}

function toTournamentPlayers(players: SessionPlayer[]): Player[] {
  return players.map(({ id, name }) => ({ id, name }));
}

function toTournamentRounds(data: SessionData): Round[] {
  return data.rounds.map((round) => ({
    number: round.number,
    byePlayerIds: data.byes
      .filter((bye) => bye.round_id === round.id)
      .map((bye) => bye.player_id),
    matches: data.matches
      .filter((match) => match.round_id === round.id)
      .map((match) => ({
        id: match.id,
        round: round.number,
        court: match.court,
        team1: [match.team_a_player_1, match.team_a_player_2],
        team2: [match.team_b_player_1, match.team_b_player_2],
        score:
          match.score_a === null || match.score_b === null
            ? undefined
            : [match.score_a, match.score_b],
      })),
  }));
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

function RoundView({
  data,
  onRefresh,
}: {
  data: SessionData;
  onRefresh: () => Promise<void>;
}) {
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const currentRound =
    data.rounds.find((round) => round.status === "active") ??
    data.rounds.find((round) => round.status === "pending") ??
    data.rounds.at(-1);
  const matches = currentRound
    ? data.matches.filter((match) => match.round_id === currentRound.id)
    : [];
  const playerNames = new Map(
    data.players.map((player) => [player.id, player.name]),
  );

  async function startSession() {
    setWorking(true);
    setActionError("");

    try {
      const players = toTournamentPlayers(data.players);
      let rounds: Round[];

      if (data.session.mode === "americano") {
        rounds = generateAmericanoRounds(players, {
          courts: data.session.court_count,
          cycles: data.session.cycle_count ?? 1,
        });
      } else {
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
        rounds = [
          generateMexicanoRound(randomized, standings, {
            courts: data.session.court_count,
          }),
        ];
      }

      await persistRounds(data, rounds);
      const supabase = createClient();
      const { error } = await supabase
        .from("sessions")
        .update({ status: "active" })
        .eq("id", data.session.id);
      if (error) throw error;
      await onRefresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "Nie udało się rozpocząć.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function createNextMexicanoRound() {
    setWorking(true);
    setActionError("");

    try {
      const players = toTournamentPlayers(data.players);
      const standings = calculateStandings(
        players,
        toTournamentRounds(data),
        {
          pointsPerMatch: data.session.points_per_match,
          byePoints: data.session.bye_points ?? 0,
        },
      );
      const round = generateMexicanoRound(players, standings, {
        courts: data.session.court_count,
      });
      await persistRounds(data, [round]);
      await onRefresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error
          ? reason.message
          : "Nie udało się utworzyć rundy.",
      );
    } finally {
      setWorking(false);
    }
  }

  if (!currentRound) {
    return (
      <section className="py-16 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-ink/45">
          Lobby
        </p>
        <h2 className="mt-3 text-3xl font-black uppercase tracking-[-0.04em]">
          {data.players.length} graczy gotowych
        </h2>
        <p className="mx-auto mt-4 max-w-sm leading-6 text-ink/55">
          Harmonogram pojawi się tutaj po rozpoczęciu rozgrywki.
        </p>
        {data.isOwner && (
          <button
            className="mt-8 min-h-14 rounded-2xl bg-ink px-7 font-bold text-paper"
            disabled={working}
            onClick={startSession}
          >
            {working ? "Losowanie…" : "Rozpocznij sesję"}
          </button>
        )}
        {actionError && <p className="form-error mt-5">{actionError}</p>}
      </section>
    );
  }

  return (
    <section className="py-7">
      <div className="mb-5 flex items-baseline justify-between">
        <h2 className="text-3xl font-black uppercase tracking-[-0.05em]">
          Runda {currentRound.number}
        </h2>
        <span className="font-mono text-xs font-bold uppercase text-ink/45">
          {matches.filter((match) => match.status === "finished").length}/
          {matches.length}
        </span>
      </div>

      <div className="space-y-3">
        {matches.map((match) => (
          <MatchCard
            key={match.id}
            match={match}
            names={playerNames}
            points={data.session.points_per_match}
            onSaved={onRefresh}
          />
        ))}
      </div>
      {data.isOwner &&
        data.session.mode === "mexicano" &&
        currentRound.status === "finished" && (
          <button
            className="mt-5 min-h-14 w-full rounded-2xl bg-ink px-5 font-bold text-paper"
            disabled={working}
            onClick={createNextMexicanoRound}
          >
            {working ? "Układam rundę…" : "Następna runda"}
          </button>
        )}
      {actionError && <p className="form-error mt-5">{actionError}</p>}
    </section>
  );
}

function MatchCard({
  match,
  names,
  onSaved,
  points,
}: {
  match: SessionMatch;
  names: Map<string, string>;
  onSaved: () => Promise<void>;
  points: number;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function saveScore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const scoreA = Number(form.get("scoreA"));
    const scoreB = Number(form.get("scoreB"));

    const supabase = createClient();
    const { error: saveError } = await supabase.rpc("set_match_score", {
      target_match_id: match.id,
      input_score_a: scoreA,
      input_score_b: scoreB,
    });

    if (saveError) {
      setError(`Wynik musi sumować się do ${points}.`);
    } else {
      await onSaved();
    }
    setSaving(false);
  }

  return (
    <article className="rounded-2xl border border-ink/12 bg-white/55 p-4">
      <p className="mb-4 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45">
        Kort {match.court}
      </p>
      <form className="grid grid-cols-[1fr_auto_1fr] items-center gap-3" onSubmit={saveScore}>
        <Team
          names={[
            names.get(match.team_a_player_1) ?? "—",
            names.get(match.team_a_player_2) ?? "—",
          ]}
        />
        <div className="flex items-center gap-1">
          <input
            aria-label="Wynik pierwszej pary"
            className="score-input"
            defaultValue={match.score_a ?? ""}
            max={points}
            min={0}
            name="scoreA"
            required
            type="number"
          />
          <span className="font-mono font-bold text-ink/30">:</span>
          <input
            aria-label="Wynik drugiej pary"
            className="score-input"
            defaultValue={match.score_b ?? ""}
            max={points}
            min={0}
            name="scoreB"
            required
            type="number"
          />
        </div>
        <Team
          align="right"
          names={[
            names.get(match.team_b_player_1) ?? "—",
            names.get(match.team_b_player_2) ?? "—",
          ]}
        />
        <div className="col-span-3 mt-2">
          {error && <p className="mb-2 text-center text-xs font-bold text-red-700">{error}</p>}
          <button
            className="min-h-11 w-full rounded-xl bg-ink font-bold text-paper disabled:opacity-50"
            disabled={saving}
          >
            {match.status === "finished" ? "Popraw wynik" : "Zapisz wynik"}
          </button>
        </div>
      </form>
    </article>
  );
}

function Team({
  align = "left",
  names,
}: {
  align?: "left" | "right";
  names: string[];
}) {
  return (
    <div className={align === "right" ? "text-right" : ""}>
      {names.map((name) => (
        <p className="truncate text-sm font-bold leading-6" key={name}>
          {name}
        </p>
      ))}
    </div>
  );
}

function StandingsView({ data }: { data: SessionData }) {
  const standings = useMemo(() => {
    const names = new Map(
      data.players.map((player) => [player.id, player.name]),
    );
    return calculateStandings(
      toTournamentPlayers(data.players),
      toTournamentRounds(data),
      {
        pointsPerMatch: data.session.points_per_match,
        byePoints: data.session.bye_points ?? 0,
      },
    ).map((standing) => ({
      ...standing,
      name: names.get(standing.playerId)!,
    }));
  }, [data]);

  return (
    <section className="py-7">
      <h2 className="text-3xl font-black uppercase tracking-[-0.05em]">
        Tabela
      </h2>
      <div className="mt-6 overflow-hidden rounded-2xl border border-ink/12 bg-white/50">
        {standings.map((row) => (
          <div
            className="grid grid-cols-[2rem_1fr_3rem_3rem] items-center gap-2 border-b border-ink/8 px-4 py-4 last:border-0"
            key={row.playerId}
          >
            <span className="font-mono text-xs font-bold text-ink/40">
              {String(row.position).padStart(2, "0")}
            </span>
            <span className="truncate font-bold">{row.name}</span>
            <span className="text-right font-mono text-xs text-ink/50">
              {row.pointDifference > 0 ? "+" : ""}
              {row.pointDifference}
            </span>
            <span className="text-right font-mono text-lg font-black">
              {row.points}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function PlayersView({ data }: { data: SessionData }) {
  return (
    <section className="py-7">
      <h2 className="text-3xl font-black uppercase tracking-[-0.05em]">
        Gracze
      </h2>
      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        {data.players.map((player, index) => (
          <div
            className="flex min-h-14 items-center gap-4 rounded-xl border border-ink/10 bg-white/45 px-4"
            key={player.id}
          >
            <span className="font-mono text-xs font-bold text-ink/35">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="font-bold">{player.name}</span>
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
      className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-bold ${
        active ? "bg-ink text-paper" : "text-ink/50"
      }`}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}
