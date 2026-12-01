"""Historical game sources for the context engine.

`FixtureHistory` answers from the in-memory replay fixture (default, no database).
`PostgresHistory` answers the same questions from the PostgreSQL projection loaded by
`npm run db:load` (D009). Both apply one eligibility window: an exclusive cutoff, the
perspective, and exclusion of the game being replayed. The replayed game itself always
comes from the replay bundle, never from history.
"""

from __future__ import annotations

import queue
import threading
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Iterator

RESULT_FIELD = {"1-0": "white", "0-1": "black", "1/2-1/2": "draws"}


def source_date(value: str) -> date:
    """Fixture source timestamps may be dates or ISO timestamps."""
    return datetime.fromisoformat(value.replace("Z", "+00:00")).date() if "T" in value else date.fromisoformat(value)


def same_position(left: dict, right: dict) -> bool:
    # The ingestion contract produces legally normalized en passant fields.
    # Checking the normalized board identity prevents a hash collision match.
    return left["key"] == right["key"] and left["fen"].split()[:4] == right["fen"].split()[:4]


@dataclass(frozen=True)
class Window:
    """Which historical games may be used: played (and, as known then, published) before the cutoff."""
    cutoff: date
    perspective: str
    exclude_id: str


class FixtureHistory:
    """History over the authored replay fixture, held in memory."""

    def __init__(self, fixture: dict[str, Any]):
        self.by_id = {game["id"]: game for game in fixture["games"]}
        self.evidence = {item["id"]: item for item in fixture["evidence"]}

    def eligible(self, window: Window) -> list[dict]:
        games = []
        for game in self.by_id.values():
            if game["id"] == window.exclude_id or source_date(game["date"]) >= window.cutoff:
                continue
            evidence = self.evidence.get(game["evidenceId"])
            if evidence is None:
                continue
            if window.perspective == "as_known_then" and source_date(evidence["publishedAt"]) >= window.cutoff:
                continue
            games.append(game)
        return sorted(games, key=lambda item: (item["date"], item["id"]), reverse=True)

    @staticmethod
    def occurrences(game: dict, position: dict) -> list[int]:
        return [index for index, candidate in enumerate(game["positions"]) if same_position(candidate, position)]

    def game(self, game_id: str) -> dict | None:
        return self.by_id.get(game_id)

    def games(self, ids) -> dict[str, dict]:
        return {game_id: self.by_id[game_id] for game_id in ids if game_id in self.by_id}

    def eligible_summary(self, window: Window, limit: int) -> tuple[int, list[str]]:
        eligible = self.eligible(window)
        return len(eligible), [game["evidenceId"] for game in eligible[:limit]]

    def matches(self, position: dict, window: Window, limit: int) -> list[tuple[str, int]]:
        found = [(game["id"], index) for game in self.eligible(window) for index in self.occurrences(game, position)]
        return found[:limit]

    def sample_size(self, position: dict, window: Window) -> int:
        return sum(1 for game in self.eligible(window) if self.occurrences(game, position))

    def next_moves(self, position: dict, window: Window) -> list[dict]:
        stats: dict[str, dict] = {}
        for game in self.eligible(window):
            seen: set[str] = set()
            for index in self.occurrences(game, position):
                if index + 1 >= len(game["positions"]):
                    continue
                continuation = game["positions"][index + 1]
                if continuation["uci"] in seen:
                    continue
                seen.add(continuation["uci"])
                stat = stats.setdefault(continuation["uci"], {"san": continuation["san"], "uci": continuation["uci"], "games": 0, "white": 0, "draws": 0, "black": 0})
                stat["games"] += 1
                if game["result"] in RESULT_FIELD:
                    stat[RESULT_FIELD[game["result"]]] += 1
        return list(stats.values())

    def novelty(self, prefix: list[dict], window: Window) -> int | None:
        """First ply in the visible prefix whose move no eligible game played from the same position."""
        eligible = self.eligible(window)
        for ply in range(1, len(prefix)):
            before, after = prefix[ply - 1], prefix[ply]
            if not any(index + 1 < len(game["positions"]) and same_position(game["positions"][index + 1], after) and game["positions"][index + 1]["uci"] == after["uci"]
                       for game in eligible for index in self.occurrences(game, before)):
                return ply
        return None

    def story_candidates(self, prefix: list[dict], window: Window, personal: set[str], min_ply: int) -> list[dict]:
        """Every (trigger, ply, game, index) that could start a story moment; the engine picks the latest per game."""
        found = []
        for game in self.eligible(window):
            is_personal = game["white"]["id"] in personal or game["black"]["id"] in personal
            positions = game["positions"]
            for ply in range(min_ply, len(prefix)):
                for index in self.occurrences(game, prefix[ply]):
                    if index == 0 or not same_position(positions[index - 1], prefix[ply - 1]):
                        found.append({"trigger": "transposition", "ply": ply, "gameId": game["id"], "index": index})
                if is_personal and ply - 1 >= min_ply:
                    for index in self.occurrences(game, prefix[ply - 1]):
                        if index + 1 < len(positions) and not same_position(positions[index + 1], prefix[ply]):
                            found.append({"trigger": "departure", "ply": ply, "gameId": game["id"], "index": index})
        return found


class Pool:
    """A small thread-safe connection pool; FastAPI runs sync endpoints on worker threads."""

    def __init__(self, factory, size: int = 4):
        self._factory, self._idle, self._slots = factory, queue.LifoQueue(), threading.BoundedSemaphore(size)

    @contextmanager
    def connection(self) -> Iterator[Any]:
        self._slots.acquire()
        connection = None
        try:
            try:
                connection = self._idle.get_nowait()
            except queue.Empty:
                connection = self._factory()
            yield connection
            self._idle.put(connection)
        except Exception:
            if connection is not None:
                try:
                    connection.close()
                except Exception:
                    pass
            raise
        finally:
            self._slots.release()


def _key(position: dict) -> bytes:
    return bytes.fromhex(position["key"])


class PostgresHistory:
    """History from the PostgreSQL projection (D009, D010).

    Next-move counts come from the daily aggregates, which hold every stored game, so the
    replayed game's own contribution is subtracted when it falls inside the window (for
    example a retrospective cutoff after it was played): otherwise its future moves would
    leak into the statistics. The served database must contain only evidence-linked games;
    construction fails otherwise, because aggregates cannot apply the per-game evidence rule.
    """

    def __init__(self, pool: Pool):
        self.pool = pool
        unsourced = self._one("select count(*) from games where evidence_id is null")[0]
        if unsourced:
            raise ValueError(f"Served history contains {unsourced} games without evidence; load approved sources only (npm run db:load).")

    @classmethod
    def connect(cls, *, host: str, port: int, user: str, password: str, database: str, size: int = 4) -> "PostgresHistory":
        from pg8000.native import Connection
        return cls(Pool(lambda: Connection(user, host=host, port=port, password=password, database=database), size))

    def _rows(self, sql: str, **params) -> list[list]:
        with self.pool.connection() as connection:
            return connection.run(sql, **params)

    def _one(self, sql: str, **params) -> list:
        rows = self._rows(sql, **params)
        return rows[0] if rows else []

    @staticmethod
    def _window(window: Window, alias: str = "g") -> tuple[str, dict]:
        clause = f"{alias}.played < :cutoff and {alias}.id <> :exclude and {alias}.evidence_id is not null"
        if window.perspective == "as_known_then":
            clause += f" and {alias}.known < :cutoff"
        return clause, {"cutoff": window.cutoff, "exclude": window.exclude_id}

    def game(self, game_id: str) -> dict | None:
        return self.games([game_id]).get(game_id)

    def games(self, ids) -> dict[str, dict]:
        ids = list(ids)
        if not ids:
            return {}
        rows = self._rows("""select g.id, g.event_id, g.title, g.played, g.result, g.synthetic, g.evidence_id,
              g.white_id, w.name, w.fide_id, g.black_id, b.name, b.fide_id
            from games g left join players w on w.id = g.white_id left join players b on b.id = g.black_id
            where g.id = any(cast(:ids as text[]))""", ids=ids)
        positions: dict[str, list[dict]] = {}
        for game_id, ply, key, fen, uci, san in self._rows("""select o.game_id, o.ply, encode(o.position_key, 'hex'), p.fen, o.uci, o.san
                from occurrences o join positions p on p.key = o.position_key where o.game_id = any(cast(:ids as text[])) order by o.game_id, o.ply""", ids=ids):
            positions.setdefault(game_id, []).append({"ply": ply, "san": san, "uci": uci, "fen": fen, "key": key, "elapsedMs": None})
        player = lambda pid, name, fide: {"id": pid, "name": name or pid, "fideId": fide}
        return {row[0]: {
            "id": row[0], "eventId": row[1], "title": row[2], "date": row[3].isoformat(), "result": row[4],
            "white": player(*row[7:10]), "black": player(*row[10:13]), "positions": positions.get(row[0], []),
            "timing": "unknown", "synthetic": row[5], "evidenceId": row[6],
        } for row in rows}

    def eligible_summary(self, window: Window, limit: int) -> tuple[int, list[str]]:
        clause, params = self._window(window)
        count = self._one(f"select count(*) from games g where {clause}", **params)[0]
        evidence = self._rows(f'select g.evidence_id from games g where {clause} order by g.played desc, g.id collate "C" desc limit :limit', limit=limit, **params)
        return count, [row[0] for row in evidence]

    def matches(self, position: dict, window: Window, limit: int) -> list[tuple[str, int]]:
        clause, params = self._window(window)
        rows = self._rows(f"""select o.game_id, o.ply from occurrences o join games g on g.id = o.game_id
            where o.position_key = :key and {clause} order by g.played desc, g.id collate "C" desc, o.ply limit :limit""", key=_key(position), limit=limit, **params)
        return [(game_id, ply) for game_id, ply in rows]

    def sample_size(self, position: dict, window: Window) -> int:
        clause, params = self._window(window)
        return self._one(f"select count(distinct o.game_id) from occurrences o join games g on g.id = o.game_id where o.position_key = :key and {clause}", key=_key(position), **params)[0]

    def next_moves(self, position: dict, window: Window) -> list[dict]:
        column = "known" if window.perspective == "as_known_then" else "played"
        rows = self._rows(f"""select uci, min(san), sum(n)::int, sum(w)::int, sum(d)::int, sum(b)::int from move_daily
            where from_key = :key and {column} < :cutoff group by uci""", key=_key(position), cutoff=window.cutoff)
        stats = {uci: {"san": san, "uci": uci, "games": n, "white": w, "draws": d, "black": b} for uci, san, n, w, d, b in rows}
        current = self._one("select played, known, result from games where id = :id", id=window.exclude_id)
        if current and current[0] < window.cutoff and (window.perspective != "as_known_then" or current[1] < window.cutoff):
            played = self._rows("""select distinct n.uci from occurrences o join occurrences n on n.game_id = o.game_id and n.ply = o.ply + 1
                where o.game_id = :id and o.position_key = :key""", id=window.exclude_id, key=_key(position))
            for (uci,) in played:
                if uci in stats:
                    stats[uci]["games"] -= 1
                    if current[2] in RESULT_FIELD:
                        stats[uci][RESULT_FIELD[current[2]]] -= 1
        return [stat for stat in stats.values() if stat["games"] > 0]

    def novelty(self, prefix: list[dict], window: Window) -> int | None:
        if len(prefix) < 2:
            return None
        clause, params = self._window(window)
        row = self._one(f"""select t.ply from unnest(cast(:plies as int[]), cast(:before as bytea[]), cast(:after as bytea[])) as t(ply, bk, ak)
            where not exists (select 1 from occurrences o join occurrences n on n.game_id = o.game_id and n.ply = o.ply + 1 join games g on g.id = o.game_id
              where o.position_key = t.bk and n.position_key = t.ak and {clause})
            order by t.ply limit 1""", plies=list(range(1, len(prefix))), before=[_key(p) for p in prefix[:-1]], after=[_key(p) for p in prefix[1:]], **params)
        return row[0] if row else None

    def story_candidates(self, prefix: list[dict], window: Window, personal: set[str], min_ply: int) -> list[dict]:
        clause, params = self._window(window)
        found: list[dict] = []
        plies = list(range(min_ply, len(prefix)))
        if plies:
            rows = self._rows(f"""select o.game_id, t.ply, o.ply from unnest(cast(:plies as int[]), cast(:keys as bytea[]), cast(:prevs as bytea[])) as t(ply, k, pk)
                join occurrences o on o.position_key = t.k join games g on g.id = o.game_id
                left join occurrences b on b.game_id = o.game_id and b.ply = o.ply - 1
                where {clause} and b.position_key is distinct from t.pk""",
                plies=plies, keys=[_key(prefix[p]) for p in plies], prevs=[_key(prefix[p - 1]) for p in plies], **params)
            found += [{"trigger": "transposition", "ply": ply, "gameId": game_id, "index": index} for game_id, ply, index in rows]
        plies = list(range(min_ply + 1, len(prefix)))
        if plies and personal:
            rows = self._rows(f"""select o.game_id, t.ply, o.ply from unnest(cast(:plies as int[]), cast(:prevs as bytea[]), cast(:keys as bytea[])) as t(ply, pk, k)
                join occurrences o on o.position_key = t.pk join occurrences n on n.game_id = o.game_id and n.ply = o.ply + 1
                join games g on g.id = o.game_id
                where {clause} and n.position_key <> t.k and (g.white_id = any(cast(:personal as text[])) or g.black_id = any(cast(:personal as text[])))""",
                plies=plies, prevs=[_key(prefix[p - 1]) for p in plies], keys=[_key(prefix[p]) for p in plies], personal=sorted(personal), **params)
            found += [{"trigger": "departure", "ply": ply, "gameId": game_id, "index": index} for game_id, ply, index in rows]
        return found
