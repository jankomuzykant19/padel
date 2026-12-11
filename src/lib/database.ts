export type GameMode = "americano" | "mexicano";

export type Session = {
  id: string;
  owner_id: string;
  name: string;
  pin: string;
  mode: GameMode;
  status: "draft" | "active" | "finished";
  court_count: number;
  cycle_count: number;
  points_per_match: number;
  bye_points: number | null;
};

export type SessionPlayer = {
  id: string;
  session_id: string;
  name: string;
  seed: number;
  active: boolean;
};

export type SessionRound = {
  id: string;
  session_id: string;
  number: number;
  status: "pending" | "active" | "finished";
};

export type SessionMatch = {
  id: string;
  session_id: string;
  round_id: string;
  court: number;
  team_a_player_1: string;
  team_a_player_2: string;
  team_b_player_1: string;
  team_b_player_2: string;
  score_a: number | null;
  score_b: number | null;
  status: "pending" | "finished";
};

export type RoundBye = {
  session_id: string;
  round_id: string;
  player_id: string;
};
