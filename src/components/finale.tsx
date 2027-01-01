"use client";

import { Crown, Share, X } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/sheets";
import { share } from "@/lib/device";
import { plural, rankPlayers, type SessionData } from "@/lib/session";

// Podium columns from left to right, as indexes into the ranking.
const PODIUM = [1, 0, 2];
const CONFETTI = Array.from({ length: 48 }, (_, index) => index);

export function Finale({
  data,
  onClose,
}: {
  data: SessionData;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const ranking = rankPlayers(data);
  const winners = ranking.filter(({ position }) => position === 1);
  const played = data.matches.filter(({ status }) => status === "finished");
  const rounds = new Set(played.map(({ round_id }) => round_id)).size;
  const names = new Map(data.players.map(({ id, name }) => [id, name]));
  const biggest = played.reduce<(typeof played)[number] | undefined>(
    (best, match) => (!best || margin(match) > margin(best) ? match : best),
    undefined,
  );

  async function shareResults() {
    const result = await share({
      title: data.session.name,
      text: [
        `${data.session.name}: wyniki`,
        ...ranking.map(
          ({ name, points, position }) => `${position}. ${name}, ${points} pkt`,
        ),
      ].join("\n"),
      url: window.location.href,
    });
    setCopied(result === "copied");
  }

  return (
    <Dialog className="finale" label="Koniec gry, podium" onClose={onClose}>
      <div aria-hidden className="confetti">
        {CONFETTI.map((index) => (
          <i
            key={index}
            style={
              {
                // Fixed pseudo-random spread: no state and no hydration issues.
                "--x": `${(index * 61) % 100}%`,
                "--drift": `${((index * 37) % 120) - 60}px`,
                "--delay": `${2.1 + ((index * 29) % 100) / 70}s`,
                "--fall": `${2.6 + ((index * 17) % 100) / 55}s`,
                "--color": ["var(--accent)", "var(--paper)", "#ff8a3d"][index % 3],
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="mx-auto flex min-h-full w-full max-w-md flex-col">
        <div className="flex items-start justify-between">
          <div className="min-w-0">
            <p className="font-mono text-xs font-bold text-accent">
              {data.session.name}
            </p>
            <h2 className="mt-2 text-5xl font-black uppercase leading-[0.85] tracking-[-0.065em]">
              Koniec
              <br />
              gry
            </h2>
          </div>
          <button
            aria-label="Zamknij podium"
            className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center"
            onClick={onClose}
            type="button"
          >
            <X size={23} />
          </button>
        </div>

        <ol className="mt-8 grid grid-cols-3 items-end gap-2">
          {PODIUM.map((index) => {
            const row = ranking[index];
            return (
              <li
                className="podium-column"
                data-place={Math.min(row.position, 3)}
                key={row.playerId}
                style={{ "--step": 2 - index } as React.CSSProperties}
              >
                <div className="podium-player">
                  {row.position === 1 && (
                    <Crown
                      aria-hidden
                      className="podium-crown mx-auto text-accent"
                      fill="currentColor"
                      size={30}
                    />
                  )}
                  <p className="line-clamp-2 break-words text-sm font-bold leading-tight">
                    {row.name}
                  </p>
                </div>
                <div className="podium-block">
                  <span className="text-5xl font-black leading-none tracking-[-0.06em]">
                    {row.position}
                  </span>
                  <span className="font-mono text-sm font-bold">
                    {row.points} pkt
                  </span>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="finale-rest">
          <p className="mt-6 text-lg font-bold leading-snug">
            {winners.length === 1
              ? `Wygrywa ${winners[0].name}, ${plural(winners[0].wins, "wygrany mecz", "wygrane mecze", "wygranych meczów")} z ${winners[0].played}.`
              : `Remis na szczycie: ${winners.map(({ name }) => name).join(", ")}.`}
          </p>

          {ranking.length > 3 && (
            <ol className="mt-5 border-t border-paper/15">
              {ranking.slice(3).map((row) => (
                <li
                  className="flex items-center gap-4 border-b border-paper/15 py-3"
                  key={row.playerId}
                >
                  <span className="w-6 font-mono text-sm font-bold text-paper/65">
                    {row.position}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-bold">
                    {row.name}
                  </span>
                  <span className="font-mono font-bold">{row.points} pkt</span>
                </li>
              ))}
            </ol>
          )}

          <p className="mt-5 text-sm leading-6 text-paper/70">
            Za wami {plural(rounds, "runda", "rundy", "rund")} i{" "}
            {plural(played.length, "mecz", "mecze", "meczów")}.
            {biggest && margin(biggest) > 0 && (
              <> Najwyższa wygrana: {describeWin(biggest, names)}.</>
            )}
          </p>
        </div>

        <div className="finale-rest mt-auto grid grid-cols-[1fr_auto] gap-2 pt-7">
          <button
            className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-accent px-5 font-bold text-ink active:scale-[0.98]"
            onClick={shareResults}
            type="button"
          >
            <Share size={19} /> {copied ? "Skopiowano" : "Udostępnij wyniki"}
          </button>
          <button
            className="min-h-14 rounded-2xl border border-paper/25 px-5 font-bold"
            onClick={onClose}
            type="button"
          >
            Zamknij
          </button>
        </div>
      </div>
    </Dialog>
  );
}

type Played = SessionData["matches"][number];

function margin(match: Played) {
  return Math.abs(match.score_a! - match.score_b!);
}

function describeWin(match: Played, names: Map<string, string>) {
  const aWon = match.score_a! > match.score_b!;
  const pair = aWon
    ? [match.team_a_player_1, match.team_a_player_2]
    : [match.team_b_player_1, match.team_b_player_2];
  const score = [match.score_a!, match.score_b!].sort((a, b) => b - a);
  return `${pair.map((id) => names.get(id)).join(" i ")} ${score.join(":")}`;
}
