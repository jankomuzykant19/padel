import type {
  RoundBye,
  Session,
  SessionMatch,
  SessionPlayer,
  SessionRound,
} from "./database";
import {
  calculateStandings,
  type Player,
  type Round,
  type Standing,
} from "./tournament";

export type SessionData = {
  session: Session;
  players: SessionPlayer[];
  rounds: SessionRound[];
  matches: SessionMatch[];
  byes: RoundBye[];
  isOwner: boolean;
};

export type RankedPlayer = Standing & {
  name: string;
  /** Places gained (+) or lost (-) in the latest round. */
  move: number;
};

export function toTournamentPlayers(players: SessionPlayer[]): Player[] {
  return players.map(({ id, name }) => ({ id, name }));
}

export function toTournamentRounds(data: SessionData): Round[] {
  return data.rounds.map((round) => {
    const matches = roundMatches(data, round);
    return {
      number: round.number,
      // Americano inserts every round up front: a bye only counts once its
      // round is being played, otherwise future byes inflate the table.
      byePlayerIds: matches.some((match) => match.status === "finished")
        ? roundByes(data, round)
        : [],
      matches: matches.map((match) => ({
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
    };
  });
}

export function roundMatches(data: SessionData, round: SessionRound) {
  return data.matches.filter((match) => match.round_id === round.id);
}

export function roundByes(data: SessionData, round: SessionRound): string[] {
  return data.byes
    .filter((bye) => bye.round_id === round.id)
    .map((bye) => bye.player_id);
}

// Derived from the matches, not from rounds.status, so a round can never look
// unfinished while all of its scores are in.
export function isRoundDone(data: SessionData, round: SessionRound): boolean {
  const matches = roundMatches(data, round);
  return (
    matches.length > 0 && matches.every((match) => match.status === "finished")
  );
}

export function getCurrentRound(data: SessionData): SessionRound | undefined {
  return (
    data.rounds.find((round) => !isRoundDone(data, round)) ?? data.rounds.at(-1)
  );
}

export function isSessionOver(data: SessionData): boolean {
  return (
    data.session.status === "finished" ||
    (data.session.mode === "americano" &&
      data.rounds.length > 0 &&
      data.rounds.every((round) => isRoundDone(data, round)))
  );
}

/** Standings after round `upTo`, with the change against the round before. */
export function rankPlayers(
  data: SessionData,
  upTo = Number.POSITIVE_INFINITY,
): RankedPlayer[] {
  const names = new Map(data.players.map(({ id, name }) => [id, name]));
  const rounds = toTournamentRounds(data).filter(
    (round) => round.number <= upTo && round.matches.some(({ score }) => score),
  );
  const standings = (played: Round[]) =>
    calculateStandings(toTournamentPlayers(data.players), played, {
      pointsPerMatch: data.session.points_per_match,
      byePoints: data.session.bye_points ?? 0,
    });
  const before = new Map(
    rounds.length > 1
      ? standings(rounds.slice(0, -1)).map((row) => [row.playerId, row.position])
      : [],
  );

  return standings(rounds).map((row) => ({
    ...row,
    name: names.get(row.playerId)!,
    move: (before.get(row.playerId) ?? row.position) - row.position,
  }));
}

export function plural(
  count: number,
  one: string,
  few: string,
  many: string,
): string {
  const tens = count % 100;
  const units = count % 10;
  if (count === 1) return `${count} ${one}`;
  if (units >= 2 && units <= 4 && (tens < 12 || tens > 14)) {
    return `${count} ${few}`;
  }
  return `${count} ${many}`;
}
