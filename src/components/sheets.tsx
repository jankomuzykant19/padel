"use client";

import { ArrowRight, ChevronDown, ChevronUp, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SessionMatch, SessionRound } from "@/lib/database";
import {
  type RankedPlayer,
  rankPlayers,
  roundByes,
  roundMatches,
  type SessionData,
} from "@/lib/session";

/** Native modal dialog: focus trap, Escape and top layer come for free. */
export function Dialog({
  children,
  className,
  label,
  onClose,
}: {
  children: React.ReactNode;
  className: string;
  label: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (ref.current?.open) return;
    ref.current?.showModal();
    // Otherwise the close button gets focus and iOS draws a ring around it.
    ref.current?.focus();
  }, []);

  return (
    <dialog
      aria-label={label}
      className={className}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClose={onClose}
      ref={ref}
      tabIndex={-1}
    >
      {children}
    </dialog>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      aria-label="Zamknij"
      className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full"
      onClick={onClick}
      type="button"
    >
      <X size={21} />
    </button>
  );
}

export function ScoreSheet({
  match,
  names,
  onClose,
  onSave,
  points,
}: {
  match: SessionMatch;
  names: Map<string, string>;
  onClose: () => void;
  onSave: (match: SessionMatch, a: number, b: number) => Promise<boolean>;
  points: number;
}) {
  const [team, setTeam] = useState<0 | 1>(0);
  const [scoreA, setScoreA] = useState(match.score_a);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const scores =
    scoreA === null ? [null, null] : ([scoreA, points - scoreA] as const);
  const teams = [
    [match.team_a_player_1, match.team_a_player_2],
    [match.team_b_player_1, match.team_b_player_2],
  ].map((ids) => ids.map((id) => names.get(id) ?? "—"));

  async function save() {
    if (scoreA === null) return;
    setSaving(true);
    setFailed(false);
    if (await onSave(match, scoreA, points - scoreA)) {
      onClose();
    } else {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <Dialog className="sheet" label={`Wynik, kort ${match.court}`} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-black uppercase tracking-[-0.04em]">
          Kort {match.court}
        </h2>
        <CloseButton onClick={onClose} />
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {teams.map((players, index) => (
          <button
            aria-pressed={team === index}
            className="rounded-2xl border-2 border-ink/10 bg-white/60 p-3 text-left transition-colors aria-pressed:border-ink aria-pressed:bg-white"
            key={index}
            onClick={() => setTeam(index as 0 | 1)}
            type="button"
          >
            {players.map((name, at) => (
              <span className="block truncate text-sm font-bold leading-5" key={at}>
                {name}
              </span>
            ))}
            <span className="mt-1 block font-mono text-4xl font-black tabular-nums">
              {scores[index] ?? "–"}
            </span>
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm text-ink/60" id="score-hint">
        Wybierz punkty pary{" "}
        <b className="text-ink">{teams[team].join(" i ")}</b>, druga para
        dostanie resztę z {points}.
      </p>
      <div
        aria-describedby="score-hint"
        className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-9"
        role="group"
      >
        {Array.from({ length: points + 1 }, (_, value) => (
          <button
            aria-pressed={scores[team] === value}
            className="min-h-12 rounded-xl bg-white/70 font-mono font-bold tabular-nums transition-transform active:scale-90 aria-pressed:bg-accent"
            key={value}
            onClick={() => setScoreA(team === 0 ? value : points - value)}
            type="button"
          >
            {value}
          </button>
        ))}
      </div>

      <div className="sheet-actions">
        {failed && (
          <p className="form-error mb-3" role="alert">
            Nie zapisano wyniku. Sprawdź połączenie i spróbuj ponownie.
          </p>
        )}
        <button
          className="primary-button"
          disabled={scoreA === null || saving}
          onClick={save}
          type="button"
        >
          {saving && <LoaderCircle className="animate-spin" size={19} />}
          {scoreA === null
            ? "Wybierz wynik"
            : saving
              ? "Zapisuję…"
              : `Zapisz ${scoreA}:${points - scoreA}`}
        </button>
      </div>
    </Dialog>
  );
}

export function RoundSummary({
  data,
  names,
  onClose,
  onDraw,
  round,
  working,
}: {
  data: SessionData;
  names: Map<string, string>;
  onClose: () => void;
  onDraw: () => void;
  round: SessionRound;
  working: boolean;
}) {
  const next = data.rounds.find(({ number }) => number === round.number + 1);
  const byes = next ? roundByes(data, next) : [];
  const pair = (...ids: string[]) =>
    ids.map((id) => names.get(id) ?? "—").join(" i ");

  return (
    <Dialog
      className="sheet"
      label={`Koniec rundy ${round.number}`}
      onClose={onClose}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="field-label mb-1 text-accent-strong">
            Wszystkie wyniki wpisane
          </p>
          <h2 className="text-3xl font-black uppercase leading-none tracking-[-0.05em]">
            Koniec rundy {round.number}
          </h2>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="mt-5">
        <Ranking rows={rankPlayers(data, round.number)} />
      </div>

      {next && (
        <div className="mt-5">
          <h3 className="field-label">Teraz runda {next.number}</h3>
          <ul className="space-y-2 text-sm">
            {roundMatches(data, next).map((match) => (
              <li className="flex gap-3" key={match.id}>
                <span className="shrink-0 font-mono text-xs font-bold leading-5 text-ink/60">
                  Kort {match.court}
                </span>
                <span>
                  <b>{pair(match.team_a_player_1, match.team_a_player_2)}</b>
                  <span className="text-ink/60"> kontra </span>
                  <b>{pair(match.team_b_player_1, match.team_b_player_2)}</b>
                </span>
              </li>
            ))}
            {byes.length > 0 && (
              <li className="text-ink/60">
                Pauza: {byes.map((id) => names.get(id)).join(", ")}
              </li>
            )}
          </ul>
        </div>
      )}

      <div className="sheet-actions">
        {next ? (
          <button className="primary-button" onClick={onClose} type="button">
            Graj rundę {next.number} <ArrowRight size={19} />
          </button>
        ) : data.isOwner ? (
          <button
            className="primary-button"
            disabled={working}
            onClick={onDraw}
            type="button"
          >
            {working ? "Układam rundę…" : `Ułóż rundę ${round.number + 1}`}
          </button>
        ) : (
          <p className="text-center text-sm text-ink/60">
            Organizator zaraz ułoży następną rundę.
          </p>
        )}
      </div>
    </Dialog>
  );
}

export function Ranking({ rows }: { rows: RankedPlayer[] }) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-2xl border border-ink/12 bg-white/60">
      <thead>
        <tr className="text-right font-mono text-[11px] text-ink/60 *:py-2.5 *:font-bold">
          <th className="w-16 pl-4 text-left" scope="col">
            <span className="sr-only">Miejsce</span>
          </th>
          <th className="text-left" scope="col">
            Gracz
          </th>
          <th className="w-12" scope="col">
            Wygr.
          </th>
          <th className="w-12" scope="col">
            +/−
          </th>
          <th className="w-16 pr-4" scope="col">
            Pkt
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            className="text-right *:border-t *:border-ink/8 *:py-3"
            key={row.playerId}
          >
            <td className="pl-4 text-left">
              <span className="flex items-center gap-1.5 font-mono text-sm font-bold">
                <span
                  className={`grid size-7 place-items-center rounded-lg ${row.position === 1 && row.points > 0 ? "bg-accent" : ""}`}
                >
                  {row.position}
                </span>
                {row.move > 0 && (
                  <ChevronUp
                    aria-label={`W górę o ${row.move}`}
                    className="text-accent-strong"
                    size={15}
                    strokeWidth={3}
                  />
                )}
                {row.move < 0 && (
                  <ChevronDown
                    aria-label={`W dół o ${-row.move}`}
                    className="text-red-700"
                    size={15}
                    strokeWidth={3}
                  />
                )}
              </span>
            </td>
            <td className="truncate pr-2 text-left font-bold">{row.name}</td>
            <td className="font-mono text-xs text-ink/60">
              {row.wins}/{row.played}
            </td>
            <td className="font-mono text-xs text-ink/60">
              {row.pointDifference > 0 ? "+" : ""}
              {row.pointDifference}
            </td>
            <td className="pr-4 font-mono text-lg font-black tabular-nums">
              {row.points}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
