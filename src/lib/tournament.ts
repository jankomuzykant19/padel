export type GameMode = "americano" | "mexicano";

export interface Player {
  id: string;
  name: string;
}

export interface Match {
  id: string;
  round: number;
  court: number;
  team1: [string, string];
  team2: [string, string];
  score?: [number, number];
}

export interface Round {
  number: number;
  matches: Match[];
  byePlayerIds: string[];
}

export interface Standing {
  playerId: string;
  position: number;
  played: number;
  wins: number;
  points: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDifference: number;
  byes: number;
}

export interface StandingOptions {
  pointsPerMatch: number;
  byePoints?: number;
}

export interface GeneratorOptions {
  courts: number;
  /** How many full Americano schedules to generate (1 = once, 2 = +rematch). */
  cycles?: number;
}

function assertPlayers(players: Player[]): void {
  if (players.length < 4) {
    throw new Error("At least four players are required");
  }

  if (new Set(players.map(({ id }) => id)).size !== players.length) {
    throw new Error("Player ids must be unique");
  }
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
}

export function isValidScore(
  score: readonly [number, number],
  pointsPerMatch: number,
): boolean {
  return (
    Number.isInteger(pointsPerMatch) &&
    pointsPerMatch > 0 &&
    Number.isInteger(score[0]) &&
    Number.isInteger(score[1]) &&
    score[0] >= 0 &&
    score[1] >= 0 &&
    score[0] + score[1] === pointsPerMatch
  );
}

export function calculateStandings(
  players: Player[],
  rounds: Round[],
  options: StandingOptions,
): Standing[] {
  assertPositiveInteger(options.pointsPerMatch, "pointsPerMatch");

  const byePoints = options.byePoints ?? 0;
  if (!Number.isFinite(byePoints) || byePoints < 0) {
    throw new Error("byePoints must be a non-negative number");
  }

  const standings = new Map<string, Standing>(
    players.map(({ id }) => [
      id,
      {
        playerId: id,
        position: 0,
        played: 0,
        wins: 0,
        points: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        pointDifference: 0,
        byes: 0,
      },
    ]),
  );

  for (const round of rounds) {
    for (const playerId of round.byePlayerIds) {
      const standing = standings.get(playerId);
      if (!standing) {
        throw new Error(`Unknown player id: ${playerId}`);
      }

      standing.byes += 1;
      standing.points += byePoints;
    }

    for (const match of round.matches) {
      if (!match.score) {
        continue;
      }
      if (!isValidScore(match.score, options.pointsPerMatch)) {
        throw new Error(`Invalid score for match ${match.id}`);
      }

      const team1Won = match.score[0] > match.score[1];
      const team2Won = match.score[1] > match.score[0];

      for (const playerId of match.team1) {
        const standing = standings.get(playerId);
        if (!standing) {
          throw new Error(`Unknown player id: ${playerId}`);
        }

        standing.played += 1;
        standing.wins += team1Won ? 1 : 0;
        standing.points += match.score[0];
        standing.pointsFor += match.score[0];
        standing.pointsAgainst += match.score[1];
      }

      for (const playerId of match.team2) {
        const standing = standings.get(playerId);
        if (!standing) {
          throw new Error(`Unknown player id: ${playerId}`);
        }

        standing.played += 1;
        standing.wins += team2Won ? 1 : 0;
        standing.points += match.score[1];
        standing.pointsFor += match.score[1];
        standing.pointsAgainst += match.score[0];
      }
    }
  }

  const ranked = [...standings.values()]
    .map((standing) => ({
      ...standing,
      pointDifference: standing.pointsFor - standing.pointsAgainst,
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.pointDifference - a.pointDifference ||
        b.wins - a.wins,
    );

  ranked.forEach((standing, index) => {
    const previous = ranked[index - 1];
    standing.position =
      previous &&
      standing.points === previous.points &&
      standing.pointDifference === previous.pointDifference &&
      standing.wins === previous.wins
        ? previous.position
        : index + 1;
  });

  return ranked;
}

export function generateAmericanoRounds(
  players: Player[],
  options: GeneratorOptions,
): Round[] {
  assertPlayers(players);
  assertPositiveInteger(options.courts, "courts");
  const cycles = options.cycles ?? 1;
  assertPositiveInteger(cycles, "cycles");

  const baseRounds = generateAmericanoCycle(players, options.courts);
  if (cycles === 1) {
    return baseRounds;
  }

  return Array.from({ length: cycles }, (_, cycleIndex) =>
    baseRounds.map((round) => {
      const number = cycleIndex * baseRounds.length + round.number;
      return {
        number,
        byePlayerIds: [...round.byePlayerIds],
        matches: round.matches.map((match) => ({
          ...match,
          id: `americano-${number}-${match.court}`,
          round: number,
        })),
      };
    }),
  ).flat();
}

function generateAmericanoCycle(players: Player[], courts: number): Round[] {
  const playerIds = players.map(({ id }) => id);
  const activeCount = Math.min(
    Math.floor(playerIds.length / 4) * 4,
    courts * 4,
  );

  if (activeCount === playerIds.length) {
    const rotation = [...playerIds];
    return Array.from({ length: playerIds.length - 1 }, (_, roundIndex) => {
      const partnerships = Array.from(
        { length: playerIds.length / 2 },
        (_, index) =>
          [rotation[index], rotation[playerIds.length - 1 - index]] as [
            string,
            string,
          ],
      );
      const matches = Array.from(
        { length: partnerships.length / 2 },
        (_, index) => ({
          id: `americano-${roundIndex + 1}-${index + 1}`,
          round: roundIndex + 1,
          court: index + 1,
          team1: partnerships[index * 2],
          team2: partnerships[index * 2 + 1],
        }),
      );
      rotation.splice(1, 0, rotation.pop()!);
      return { number: roundIndex + 1, matches, byePlayerIds: [] };
    });
  }

  const divisor = greatestCommonDivisor(playerIds.length, activeCount);
  const roundsPerCycle = playerIds.length / divisor;
  const gamesPerCycle = activeCount / divisor;
  const scheduleCycles = Math.ceil((playerIds.length - 1) / gamesPerCycle);
  const patterns = [
    [0, 3, 1, 2],
    [0, 2, 1, 3],
    [0, 1, 2, 3],
  ];

  return Array.from(
    { length: roundsPerCycle * scheduleCycles },
    (_, roundIndex) => {
      const start =
        (((roundIndex % roundsPerCycle) * activeCount +
          Math.floor(roundIndex / roundsPerCycle)) %
          playerIds.length);
      const playing = Array.from(
        { length: activeCount },
        (_, index) => playerIds[(start + index) % playerIds.length],
      );
      const pattern = patterns[roundIndex % patterns.length];
      const matches = Array.from(
        { length: activeCount / 4 },
        (_, matchIndex) => {
          const group = playing.slice(matchIndex * 4, matchIndex * 4 + 4);
          return {
            id: `americano-${roundIndex + 1}-${matchIndex + 1}`,
            round: roundIndex + 1,
            court: matchIndex + 1,
            team1: [group[pattern[0]], group[pattern[1]]] as [string, string],
            team2: [group[pattern[2]], group[pattern[3]]] as [string, string],
          };
        },
      );
      const playingIds = new Set(playing);

      return {
        number: roundIndex + 1,
        matches,
        byePlayerIds: playerIds.filter((id) => !playingIds.has(id)),
      };
    },
  );
}

function greatestCommonDivisor(first: number, second: number): number {
  while (second !== 0) {
    [first, second] = [second, first % second];
  }
  return first;
}

export function generateMexicanoRound(
  players: Player[],
  standings: Standing[],
  options: GeneratorOptions,
): Round {
  assertPlayers(players);
  assertPositiveInteger(options.courts, "courts");

  const standingByPlayer = new Map(
    standings.map((standing) => [standing.playerId, standing]),
  );
  if (
    standings.length !== players.length ||
    players.some(({ id }) => !standingByPlayer.has(id))
  ) {
    throw new Error("A standing is required for every player");
  }

  const rankedPlayers = [...players].sort((a, b) => {
    const first = standingByPlayer.get(a.id)!;
    const second = standingByPlayer.get(b.id)!;
    return (
      first.position - second.position ||
      second.points - first.points ||
      second.pointDifference - first.pointDifference ||
      second.wins - first.wins ||
      a.id.localeCompare(b.id)
    );
  });
  const rank = new Map(
    rankedPlayers.map((player, index) => [player.id, index]),
  );
  const playingCount = Math.min(
    Math.floor(players.length / 4) * 4,
    options.courts * 4,
  );
  const selected = [...rankedPlayers]
    .sort((a, b) => {
      const first = standingByPlayer.get(a.id)!;
      const second = standingByPlayer.get(b.id)!;
      return (
        first.played - second.played ||
        first.byes - second.byes ||
        rank.get(a.id)! - rank.get(b.id)!
      );
    })
    .slice(0, playingCount)
    .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);

  const roundNumber =
    Math.max(
      0,
      ...standings.map((standing) => standing.played + standing.byes),
    ) + 1;
  const matches: Match[] = [];

  for (let index = 0; index < selected.length; index += 4) {
    const group = selected.slice(index, index + 4);
    matches.push({
      id: `mexicano-${roundNumber}-${matches.length + 1}`,
      round: roundNumber,
      court: matches.length + 1,
      team1: [group[0].id, group[3].id],
      team2: [group[1].id, group[2].id],
    });
  }

  const selectedIds = new Set(selected.map(({ id }) => id));
  return {
    number: roundNumber,
    matches,
    byePlayerIds: rankedPlayers
      .filter(({ id }) => !selectedIds.has(id))
      .map(({ id }) => id),
  };
}
