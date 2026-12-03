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


class HistoryUnavailable(RuntimeError):
    """A bounded database operation could not finish; no partial response is safe."""


class ProvenanceError(ValueError):
    """Stored history cannot safely be served without consistent evidence."""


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

    @contextmanager
    def read_session(self):
        yield

    def validate_provenance(self):
        # Fixture mode deliberately supports missing evidence as an empty state.
        pass

    def evidence_records(self, ids) -> dict[str, dict]:
        return {eid: self.evidence[eid] for eid in sorted(set(ids)) if eid in self.evidence}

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

    def story_candidates(self, prefix: list[dict], window: Window, personal: set[str], min_ply: int, ranking: dict | None = None) -> list[dict]:
        """Every (trigger, ply, game, index) that could start a story moment; the engine picks the latest per game."""
        found = []
        for game in self.eligible(window):
            is_personal = game["white"]["id"] in personal or game["black"]["id"] in personal
            positions = game["positions"]
            for ply in range(min_ply, len(prefix)):
                joined = self.occurrences(game, prefix[ply])
                # Repeated positions have several possible alignments. A different
                # visit must not manufacture a transposition when this game also
                # reached the position directly from the current predecessor.
                if not any(index > 0 and same_position(positions[index - 1], prefix[ply - 1]) for index in joined):
                    for index in joined:
                        found.append({"trigger": "transposition", "ply": ply, "gameId": game["id"], "index": index})
                if is_personal and ply - 1 >= min_ply:
                    shared = self.occurrences(game, prefix[ply - 1])
                    if any(index + 1 < len(positions) and same_position(positions[index + 1], prefix[ply]) for index in shared):
                        continue
                    for index in shared:
                        if index + 1 < len(positions):
                            found.append({"trigger": "departure", "ply": ply, "gameId": game["id"], "index": index})
        return found


class Pool:
    """A small thread-safe connection pool; FastAPI runs sync endpoints on worker threads."""

    def __init__(self, factory, size: int = 4, wait_seconds: float = 2):
        if wait_seconds <= 0:
            raise ValueError("Pool wait must be positive")
        self.wait_seconds = wait_seconds
        self._factory, self._idle, self._slots = factory, queue.LifoQueue(), threading.BoundedSemaphore(size)

    def close(self):
        """Release idle sockets after a failed startup or completed test run."""
        while True:
            try:
                self._idle.get_nowait().close()
            except queue.Empty:
                break

    @contextmanager
    def connection(self) -> Iterator[Any]:
        if not self._slots.acquire(timeout=self.wait_seconds):
            raise HistoryUnavailable("History service is busy. Please retry.")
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

    def __init__(self, pool: Pool, statement_timeout_ms: int = 5000):
        if isinstance(statement_timeout_ms, bool) or not isinstance(statement_timeout_ms, int) or not 1 <= statement_timeout_ms <= 60000:
            raise ValueError("History statement timeout must be an integer from 1 to 60000 milliseconds")
        self.statement_timeout_ms = statement_timeout_ms
        self.pool = pool
        self._session = threading.local()
        with self.read_session():
            self.validate_provenance()

    @contextmanager
    def read_session(self):
        """One response sees one read-only snapshot, even during concurrent imports.

        Nested engine/route scopes reuse the same connection and validation result.
        Thread-local state is confined to synchronous FastAPI handlers.
        """
        if getattr(self._session, "connection", None) is not None:
            yield
            return
        with self.pool.connection() as connection:
            connection.run("begin isolation level repeatable read read only")
            self._session.connection = connection
            self._session.validated = False
            try:
                connection.run("select set_config('statement_timeout', :timeout, true)", timeout=str(self.statement_timeout_ms))
                yield
                connection.run("commit")
            except BaseException as error:
                connection.run("rollback")
                details = error.args[0] if error.args and isinstance(error.args[0], dict) else {}
                if details.get("C") == "57014":
                    raise HistoryUnavailable("History query exceeded its time limit. Please retry.") from error
                raise
            finally:
                self._session.connection = None
                self._session.validated = False

    def validate_provenance(self):
        if getattr(self._session, "validated", False):
            return
        ready = self._one("select to_regclass('sources'), to_regclass('evidence')")
        if not all(ready):
            raise ProvenanceError("History provenance schema is missing. Run npm run db:provenance for the authored fixture database.")
        invalid = self._one("""select count(*) from games g
            left join evidence e on e.id = g.evidence_id
            left join sources s on s.id = e.source_id
            where e.id is null or s.id is null or g.known <> e.published_at""")[0]
        if invalid:
            raise ProvenanceError(f"Served history contains {invalid} games without evidence or with inconsistent publication dates. Backfill approved provenance or reimport corrected records.")

        if getattr(self._session, "connection", None) is not None:
            self._session.validated = True

    def evidence_records(self, ids) -> dict[str, dict]:
        ids = sorted(set(ids))
        if not ids:
            return {}
        rows = self._rows("""select e.id, e.title, e.kind, e.source, e.published_at, e.description, e.synthetic
            from evidence e join sources s on s.id = e.source_id
            where e.id = any(cast(:ids as text[])) order by e.id collate "C"
            """, ids=ids)
        return {row[0]: {"id": row[0], "title": row[1], "kind": row[2], "source": row[3],
                         "publishedAt": row[4].isoformat(), "description": row[5], "synthetic": row[6]} for row in rows}

    @classmethod
    def connect(cls, *, host: str, port: int, user: str, password: str, database: str, size: int = 4, statement_timeout_ms: int = 5000) -> "PostgresHistory":
        from pg8000.native import Connection
        pool = Pool(lambda: Connection(user, host=host, port=port, password=password, database=database), size)
        try:
            return cls(pool, statement_timeout_ms=statement_timeout_ms)
        except Exception:
            pool.close()
            raise

    def _rows(self, sql: str, **params) -> list[list]:
        connection = getattr(self._session, "connection", None)
        if connection is not None:
            return connection.run(sql, **params)
        with self.read_session():
            return self._rows(sql, **params)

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
        row = self._one(f"""with eligible as (select g.id, g.played, g.evidence_id from games g where {clause})
            select (select count(*) from eligible), array(
              select evidence_id from eligible order by played desc, id collate "C" desc limit :limit)
            """, limit=limit, **params)
        return row[0], row[1]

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

    def story_candidates(self, prefix: list[dict], window: Window, personal: set[str], min_ply: int, ranking: dict | None = None) -> list[dict]:
        clause, params = self._window(window)
        plies = list(range(min_ply, len(prefix)))
        if not plies:
            return []
        # Deduplicate all repeated occurrences before selecting winners. An arbitrary
        # early LIMIT would change latest-per-game selection and category priority.
        sql = f"""with timeline as (
            select * from unnest(cast(:plies as int[]), cast(:keys as bytea[]), cast(:prevs as bytea[])) t(ply, k, pk)
          ), candidates as (
            select o.game_id, t.ply, o.ply as idx, 'transposition' as trigger, 0 as priority
            from timeline t join occurrences o on o.position_key=t.k join games g on g.id=o.game_id
            where {clause} and not exists (
              select 1 from occurrences visited join occurrences previous
                on previous.game_id=visited.game_id and previous.ply=visited.ply-1
              where visited.game_id=o.game_id and visited.position_key=t.k and previous.position_key=t.pk)
            union all
            select o.game_id, t.ply, o.ply as idx, 'departure' as trigger, 1 as priority
            from timeline t join occurrences o on o.position_key=t.pk
              join occurrences n on n.game_id=o.game_id and n.ply=o.ply+1 join games g on g.id=o.game_id
            where t.ply > :minimum and {clause}
              and (g.white_id=any(cast(:personal as text[])) or g.black_id=any(cast(:personal as text[])))
              and not exists (
                select 1 from occurrences visited join occurrences following
                  on following.game_id=visited.game_id and following.ply=visited.ply+1
                where visited.game_id=o.game_id and visited.position_key=t.pk and following.position_key=t.k)
          ), latest as (
            select distinct on (game_id) game_id, ply, idx, trigger from candidates
            order by game_id, ply desc, priority desc, idx
          )
          select l.game_id, l.ply, l.idx, l.trigger from latest l
        """
        params.update(plies=plies, keys=[_key(prefix[p]) for p in plies], prevs=[_key(prefix[p-1]) for p in plies],
                      minimum=min_ply, personal=sorted(personal))
        if ranking is not None:
            sql += """join games g on g.id=l.game_id
              order by l.ply desc, case
                when g.white_id=any(cast(:connected as text[])) or g.black_id=any(cast(:connected as text[])) then 1
                when g.white_id=any(cast(:participants as text[])) or g.black_id=any(cast(:participants as text[])) then 2
                else 3 end,
                (cast(l.ply as text) || ':' || l.trigger || ':' || l.game_id || ':' || cast(l.idx as text)) collate "C"
              limit :budget"""
            params.update(connected=sorted(ranking["connected"]), participants=sorted(ranking["participants"]), budget=ranking["limit"])
        rows = self._rows(sql, **params)
        return [{"trigger": trigger, "ply": ply, "gameId": game_id, "index": index} for game_id, ply, index, trigger in rows]
