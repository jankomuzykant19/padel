import { describe, expect, it } from "vitest";

import {
  calculateStandings,
  generateAmericanoRounds,
  generateMexicanoRound,
  isValidScore,
  type Match,
  type Player,
  type Round,
  type Standing,
} from "./tournament";

function createPlayers(count: number): Player[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
  }));
}

function createStandings(players: Player[]): Standing[] {
  return players.map(({ id }, index) => ({
    playerId: id,
    position: index + 1,
    played: 0,
    wins: 0,
    points: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    pointDifference: 0,
    byes: 0,
  }));
}

function createMatch(
  id: string,
  team1: [string, string],
  team2: [string, string],
  score: [number, number],
): Match {
  return { id, round: 1, court: 1, team1, team2, score };
}

describe("isValidScore", () => {
  it("validates a configurable points sum", () => {
    expect(isValidScore([10, 6], 16)).toBe(true);
    expect(isValidScore([11, 6], 16)).toBe(false);
    expect(isValidScore([12, 9], 21)).toBe(true);
    expect(isValidScore([-1, 17], 16)).toBe(false);
    expect(isValidScore([8.5, 7.5], 16)).toBe(false);
  });
});

describe("calculateStandings", () => {
  it("ranks by points, point difference and wins, preserving shared positions", () => {
    const players = createPlayers(8);
    const rounds: Round[] = [
      {
        number: 1,
        byePlayerIds: [],
        matches: [
          createMatch("m1", ["p1", "p5"], ["p6", "p7"], [16, 0]),
          createMatch("m2", ["p1", "p5"], ["p6", "p7"], [0, 16]),
          createMatch("m3", ["p2", "p8"], ["p3", "p4"], [8, 8]),
          createMatch("m4", ["p2", "p8"], ["p3", "p4"], [8, 8]),
        ],
      },
    ];

    const standings = calculateStandings(players, rounds, {
      pointsPerMatch: 16,
    });
    const first = standings.find((standing) => standing.playerId === "p1")!;
    const second = standings.find((standing) => standing.playerId === "p2")!;

    expect(first.points).toBe(second.points);
    expect(first.pointDifference).toBe(second.pointDifference);
    expect(first.wins).toBeGreaterThan(second.wins);
    expect(first.position).toBeLessThan(second.position);
    expect(
      standings.find((standing) => standing.playerId === "p5")!.position,
    ).toBe(first.position);
  });

  it("uses point difference before wins", () => {
    const players = createPlayers(8);
    const rounds: Round[] = [
      {
        number: 1,
        byePlayerIds: [],
        matches: [
          createMatch("m1", ["p1", "p5"], ["p6", "p7"], [10, 6]),
          createMatch("m2", ["p2", "p8"], ["p3", "p4"], [8, 8]),
        ],
      },
      {
        number: 2,
        byePlayerIds: ["p2"],
        matches: [],
      },
    ];

    const standings = calculateStandings(players, rounds, {
      pointsPerMatch: 16,
      byePoints: 2,
    });

    expect(
      standings.find((standing) => standing.playerId === "p1")!.position,
    ).toBeLessThan(
      standings.find((standing) => standing.playerId === "p2")!.position,
    );
  });

  it("adds configurable bye points to ranking points", () => {
    const players = createPlayers(5);
    const rounds: Round[] = [
      {
        number: 1,
        matches: [
          createMatch("m1", ["p2", "p3"], ["p4", "p5"], [8, 8]),
        ],
        byePlayerIds: ["p1"],
      },
    ];

    const standings = calculateStandings(players, rounds, {
      pointsPerMatch: 16,
      byePoints: 10,
    });
    const byeStanding = standings.find(
      (standing) => standing.playerId === "p1",
    )!;

    expect(byeStanding.points).toBe(10);
    expect(byeStanding.byes).toBe(1);
    expect(byeStanding.position).toBe(1);
  });
});

describe("generateAmericanoRounds", () => {
  it.each([
    [4, 1],
    [5, 2],
    [6, 2],
    [8, 1],
    [8, 2],
    [12, 3],
  ])(
    "creates a balanced full cycle for %i players",
    (playerCount, courts) => {
      const players = createPlayers(playerCount);
      const rounds = generateAmericanoRounds(players, { courts });
      const games = new Map(players.map(({ id }) => [id, 0]));

      for (const round of rounds) {
        expect(round.matches.length).toBeLessThanOrEqual(courts);
        const participants = round.matches.flatMap((match) => [
          ...match.team1,
          ...match.team2,
        ]);
        expect(new Set(participants).size).toBe(participants.length);

        for (const playerId of participants) {
          games.set(playerId, games.get(playerId)! + 1);
        }
      }

      expect(new Set(games.values()).size).toBe(1);
    },
  );

  it("rotates every partner and opponent for four players", () => {
    const players = createPlayers(4);
    const rounds = generateAmericanoRounds(players, { courts: 1 });
    const partners = new Set<string>();
    const opponents = new Set<string>();

    for (const match of rounds.flatMap(({ matches }) => matches)) {
      const team = match.team1.includes("p1") ? match.team1 : match.team2;
      const otherTeam = team === match.team1 ? match.team2 : match.team1;
      partners.add(team.find((id) => id !== "p1")!);
      otherTeam.forEach((id) => opponents.add(id));
    }

    expect(partners).toEqual(new Set(["p2", "p3", "p4"]));
    expect(opponents).toEqual(new Set(["p2", "p3", "p4"]));
  });

  it("mixes groups when courts cannot fit every player", () => {
    const players = createPlayers(8);
    const rounds = generateAmericanoRounds(players, { courts: 1 });
    const partners = new Set<string>();

    for (const match of rounds.flatMap(({ matches }) => matches)) {
      const team = match.team1.includes("p1") ? match.team1 : match.team2;
      if (team.includes("p1")) {
        partners.add(team.find((id) => id !== "p1")!);
      }
    }

    expect(partners.size).toBeGreaterThanOrEqual(4);
  });

  it("repeats the full schedule for rematch cycles", () => {
    const players = createPlayers(4);
    const once = generateAmericanoRounds(players, { courts: 1 });
    const twice = generateAmericanoRounds(players, { courts: 1, cycles: 2 });

    expect(twice).toHaveLength(once.length * 2);
    expect(twice.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(twice.slice(0, once.length).map(({ matches }) => matches)).toEqual(
      once.map(({ matches }) => matches),
    );
    expect(
      twice.slice(once.length).map(({ matches }) =>
        matches.map(({ team1, team2, court }) => ({ team1, team2, court })),
      ),
    ).toEqual(
      once.map(({ matches }) =>
        matches.map(({ team1, team2, court }) => ({ team1, team2, court })),
      ),
    );
  });
});

describe("generateMexicanoRound", () => {
  it("groups ranked players as 1+4 against 2+3", () => {
    const players = createPlayers(8);
    const round = generateMexicanoRound(
      players,
      createStandings(players),
      { courts: 2 },
    );

    expect(round.matches[0].team1).toEqual(["p1", "p4"]);
    expect(round.matches[0].team2).toEqual(["p2", "p3"]);
    expect(round.matches[1].team1).toEqual(["p5", "p8"]);
    expect(round.matches[1].team2).toEqual(["p6", "p7"]);
  });

  it.each([5, 6])(
    "rotates byes fairly for %i players",
    (playerCount) => {
      const players = createPlayers(playerCount);
      const standings = createStandings(players);

      for (let index = 0; index < playerCount; index += 1) {
        const round = generateMexicanoRound(players, standings, { courts: 1 });
        const playing = new Set(
          round.matches.flatMap((match) => [
            ...match.team1,
            ...match.team2,
          ]),
        );

        for (const standing of standings) {
          if (playing.has(standing.playerId)) {
            standing.played += 1;
          } else {
            standing.byes += 1;
          }
        }
      }

      const played = standings.map(({ played }) => played);
      expect(Math.max(...played) - Math.min(...played)).toBeLessThanOrEqual(1);
    },
  );

  it("respects the court limit", () => {
    const players = createPlayers(8);
    const round = generateMexicanoRound(
      players,
      createStandings(players),
      { courts: 1 },
    );

    expect(round.matches).toHaveLength(1);
    expect(round.byePlayerIds).toHaveLength(4);
  });
});
