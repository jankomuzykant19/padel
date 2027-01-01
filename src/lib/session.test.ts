import { describe, expect, it } from "vitest";
import type { GameMode } from "./database";
import {
  getCurrentRound,
  isSessionOver,
  plural,
  rankPlayers,
  type SessionData,
} from "./session";

/** 5 players, 1 court: each round one of them pauses. */
function createSession(
  scores: ([number, number] | null)[],
  mode: GameMode = "americano",
): SessionData {
  const ids = ["a", "b", "c", "d", "e"];
  const lineup = (index: number) =>
    ids.map((_, offset) => ids[(index + offset) % ids.length]);

  return {
    session: {
      id: "s",
      owner_id: "o",
      name: "Test",
      pin: "ABC234",
      mode,
      status: "active",
      court_count: 1,
      cycle_count: 1,
      points_per_match: 16,
      bye_points: 8,
    },
    players: ids.map((id, seed) => ({
      id,
      session_id: "s",
      name: id.toUpperCase(),
      seed,
      active: true,
    })),
    rounds: scores.map((_, index) => ({
      id: `r${index + 1}`,
      session_id: "s",
      number: index + 1,
      status: "active",
    })),
    matches: scores.map((score, index) => {
      const [a1, a2, b1, b2] = lineup(index);
      return {
        id: `m${index + 1}`,
        session_id: "s",
        round_id: `r${index + 1}`,
        court: 1,
        team_a_player_1: a1,
        team_a_player_2: a2,
        team_b_player_1: b1,
        team_b_player_2: b2,
        score_a: score?.[0] ?? null,
        score_b: score?.[1] ?? null,
        status: score ? "finished" : "pending",
      };
    }),
    byes: scores.map((_, index) => ({
      session_id: "s",
      round_id: `r${index + 1}`,
      player_id: lineup(index)[4],
    })),
    isOwner: true,
  };
}

const points = (data: SessionData, upTo?: number) =>
  Object.fromEntries(
    rankPlayers(data, upTo).map((row) => [row.playerId, row.points]),
  );

describe("session progress", () => {
  it("moves to the first round without all scores, even if its status lags", () => {
    expect(getCurrentRound(createSession([null, null]))?.number).toBe(1);
    expect(getCurrentRound(createSession([[9, 7], null]))?.number).toBe(2);
    expect(getCurrentRound(createSession([[9, 7], [8, 8]]))?.number).toBe(2);
  });

  it("ends Americano with its last score, Mexicano only when closed", () => {
    expect(isSessionOver(createSession([]))).toBe(false);
    expect(isSessionOver(createSession([[9, 7], null]))).toBe(false);
    expect(isSessionOver(createSession([[9, 7], [8, 8]]))).toBe(true);

    const mexicano = createSession([[9, 7], [8, 8]], "mexicano");
    expect(isSessionOver(mexicano)).toBe(false);
    mexicano.session.status = "finished";
    expect(isSessionOver(mexicano)).toBe(true);
  });
});

describe("rankPlayers", () => {
  it("does not award points for byes in rounds nobody has played yet", () => {
    expect(points(createSession([null, null, null]))).toEqual({
      a: 0, b: 0, c: 0, d: 0, e: 0,
    });
    expect(points(createSession([[10, 6], null, null]))).toEqual({
      a: 10, b: 10, c: 6, d: 6, e: 8,
    });
  });

  it("reports the table and movement after a given round", () => {
    const data = createSession([[10, 6], [0, 16], null]);

    expect(points(data, 1)).toEqual({ a: 10, b: 10, c: 6, d: 6, e: 8 });
    expect(rankPlayers(data, 1).every(({ move }) => move === 0)).toBe(true);

    const second = rankPlayers(data, 2);
    expect(second[0]).toMatchObject({ playerId: "e", points: 24, move: 2 });
    expect(second.find(({ playerId }) => playerId === "b")).toMatchObject({
      points: 10,
      move: -3,
    });
  });
});

describe("plural", () => {
  it.each([
    [1, "1 runda"],
    [3, "3 rundy"],
    [5, "5 rund"],
    [12, "12 rund"],
    [22, "22 rundy"],
  ])("declines %i", (count, expected) => {
    expect(plural(count, "runda", "rundy", "rund")).toBe(expected);
  });
});
