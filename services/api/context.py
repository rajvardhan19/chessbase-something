"""Deterministic context cards over a historical game source.

The replayed game comes from the replay bundle; history comes from a `HistorySource`
(in-memory fixture by default, PostgreSQL with HISTORY_BACKEND=postgres). Card rules
live here so both sources produce identical responses.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from .history import FixtureHistory, Window, same_position, source_date

__all__ = ["ContextEngine", "same_position", "source_date"]

# Shared positions shallower than this are too generic to be a story (every game
# in an opening shares them). A tunable M1 rule; M3 owns evaluated ranking.
MIN_STORY_PLY = 4
CARD_BUDGET = 3
# Responses list at most this many matches and novelty evidence references; sampleSize and
# the novelty body still report the full counts. Pagination is part of the M0 contract work.
MATCH_LIMIT = 50
EVIDENCE_LIMIT = 50
CATEGORY_RANK = {"novelty": 0, "connection": 1, "player_history": 2, "history": 3}


def move_label(ply: int, san: str | None) -> str:
    if ply == 0:
        return "the starting position"
    return f'{(ply + 1) // 2}{"." if ply % 2 else "…"}{san}'


def side_to_move(position: dict) -> str:
    return "white" if position["fen"].split()[1] == "w" else "black"


class ContextEngine:
    def __init__(self, fixture: dict[str, Any], min_story_ply: int = MIN_STORY_PLY, history=None):
        self.fixture = fixture
        self.min_story_ply = max(1, min_story_ply)
        self.games = {game["id"]: game for game in fixture["games"]}
        self.players = {game[color]["id"]: game[color] for game in fixture["games"] for color in ("white", "black")}
        self.history = history if history is not None else FixtureHistory(fixture)

    @property
    def evidence(self) -> dict[str, dict]:
        """Replay bootstrap evidence comes from the selected history source."""
        ids = {g["evidenceId"] for g in self.fixture["games"]}
        ids.update(r["evidenceId"] for r in self.fixture["relationships"])
        return self.history.evidence_records(ids)

    def eligible_relations(self, current: dict, window: Window, evidence: dict | None = None) -> list[dict]:
        """Relationships valid on the replayed game's date, evidenced, and (as known then) public before the cutoff."""
        played_on = source_date(current["date"])
        evidence = evidence if evidence is not None else self.history.evidence_records(r["evidenceId"] for r in self.fixture["relationships"])
        eligible = []
        for relation in sorted(self.fixture["relationships"], key=lambda item: item["id"]):
            first, second = relation["playerIds"]
            if first == second or source_date(relation["validFrom"]) > played_on:
                continue
            if relation["validTo"] is not None and source_date(relation["validTo"]) < played_on:
                continue
            record = evidence.get(relation["evidenceId"])
            if record is None:
                continue
            if window.perspective == "as_known_then" and (source_date(relation["knownFrom"]) >= window.cutoff or source_date(record["publishedAt"]) >= window.cutoff):
                continue
            eligible.append(relation)
        return eligible

    def relationship(self, current: dict, historical: dict, window: Window, relations: list | None = None) -> dict | None:
        current_players = {current["white"]["id"], current["black"]["id"]}
        historical_players = {historical["white"]["id"], historical["black"]["id"]}
        for relation in relations if relations is not None else self.eligible_relations(current, window):
            first, second = relation["playerIds"]
            if (first in current_players and second in historical_players) or (second in current_players and first in historical_players):
                return relation
        return None

    def personal_players(self, current: dict, window: Window, relations: list | None = None) -> set[str]:
        """Current participants plus players linked to them by an eligible relationship."""
        current_players = {current["white"]["id"], current["black"]["id"]}
        personal = set(current_players)
        for relation in relations if relations is not None else self.eligible_relations(current, window):
            first, second = relation["playerIds"]
            if first in current_players:
                personal.add(second)
            if second in current_players:
                personal.add(first)
        return personal

    def query(self, game_id: str, ply: int, as_of: date, perspective: str) -> dict:
        with self.history.read_session():
            return self._query(game_id, ply, as_of, perspective)

    def _query(self, game_id: str, ply: int, as_of: date, perspective: str) -> dict:
        self.history.validate_provenance()
        current = self.games[game_id]
        position = current["positions"][ply]
        window = Window(as_of, perspective, current["id"])
        relation_evidence = self.history.evidence_records(r["evidenceId"] for r in self.fixture["relationships"])
        relations = self.eligible_relations(current, window, relation_evidence)
        current_prefix = [item["uci"] for item in current["positions"][1:ply + 1]]

        found = self.history.matches(position, window, MATCH_LIMIT)
        participants = {current["white"]["id"], current["black"]["id"]}
        connected = set()
        for relation in relations:
            first, second = relation["playerIds"]
            if first in participants:
                connected.add(second)
            if second in participants:
                connected.add(first)
        moments = self.story_moments(current, ply, window, self.personal_players(current, window, relations),
                                     ranking={"connected": connected, "participants": participants, "limit": CARD_BUDGET})
        historical = self.history.games({game_id for game_id, _ in found} | {moment["gameId"] for moment in moments})
        for game in historical.values():
            for color in ("white", "black"):
                self.players.setdefault(game[color]["id"], game[color])

        matches: list[dict] = []
        for match_game_id, index in found:
            past = historical[match_game_id]
            relation = self.relationship(current, past, window, relations)
            matches.append({
                "gameId": match_game_id, "matchedPly": index, "currentPly": ply,
                "type": "exact_position" if current_prefix == [item["uci"] for item in past["positions"][1:index + 1]] else "transposition",
                # This match is anchored at the currently visible position.
                # No continuation is visible yet. Different earlier move
                # orders are a transposition, not a continuation divergence.
                "firstDivergencePly": None,
                "relationshipId": relation["id"] if relation else None,
                "evidenceIds": [past["evidenceId"]] + ([relation["evidenceId"]] if relation else []),
            })
        matches.sort(key=lambda item: (item["relationshipId"] is None, item["gameId"], item["matchedPly"]))

        cards = []
        for moment in moments:
            past = historical[moment["gameId"]]
            cards.append(self.story_card(current, {**moment, "game": past, "relation": self.relationship(current, past, window, relations)}))

        eligible_count, evidence_ids = self.history.eligible_summary(window, EVIDENCE_LIMIT)
        novelty = self.history.novelty(current["positions"][:ply + 1], window) if eligible_count else None
        if novelty is not None:
            cards.append({
                "id": f'{game_id}:novelty:{novelty}', "category": "novelty", "trigger": "novelty", "triggerPly": novelty,
                "title": "First seen in this fixture corpus",
                "body": f'{move_label(novelty, current["positions"][novelty]["san"])} is the first move here without an earlier matching continuation among {eligible_count} eligible fictional games. This is not a claim about chess theory.',
                "relevance": f'Historical games and source dates are filtered before {as_of.isoformat()}.',
                "evidenceIds": evidence_ids, "match": None, "synthetic": True,
            })

        # The feed shows the most recent moments first; at the same ply a novelty
        # outranks a connection, which outranks player history, then plain history.
        cards.sort(key=lambda card: (-card["triggerPly"], CATEGORY_RANK[card["category"]], card["id"]))
        cards = cards[:CARD_BUDGET]
        referenced = {eid for item in cards + matches for eid in item["evidenceIds"]}
        evidence = self.history.evidence_records(referenced - relation_evidence.keys())
        evidence.update({eid: item for eid, item in relation_evidence.items() if eid in referenced})
        return {
            "version": 1, "gameId": game_id, "visiblePly": ply, "asOf": as_of.isoformat(), "perspective": perspective,
            "position": position, "cards": cards, "matches": matches,
            "evidence": [evidence[eid] for eid in sorted(evidence)],
            "nextMoves": sorted(self.history.next_moves(position, window), key=lambda item: (-item["games"], item["san"])),
            "sampleSize": self.history.sample_size(position, window), "coverage": self.fixture["coverage"],
            "playerSurprise": {"status": "insufficient_history", "label": "Not enough history to judge this player's surprise."},
        }

    def story_moments(self, current: dict, visible_ply: int, window: Window, personal: set[str] | None = None, ranking: dict | None = None) -> list[dict]:
        """Latest story moment per historical game, using only plies up to visible_ply.

        A transposition moment fires when a historical game reaches the current
        position without having shared the previous one. A departure moment fires
        when the current game leaves a position the historical game continued from,
        but only for games involving a current participant or a documented
        relationship. A moment depends only on plies up to its trigger, so a card
        never changes as the cursor moves forward and disappears on backward scrub.
        Per game the latest ply wins; at the same ply a departure supersedes a
        transposition; for one (ply, trigger) the earliest occurrence index is used.
        """
        prefix = current["positions"][:visible_ply + 1]
        candidates = self.history.story_candidates(prefix, window, personal if personal is not None else self.personal_players(current, window), self.min_story_ply, ranking=ranking)
        first_index: dict[tuple[str, int, str], int] = {}
        for candidate in candidates:
            slot = (candidate["gameId"], candidate["ply"], candidate["trigger"])
            first_index[slot] = min(first_index.get(slot, candidate["index"]), candidate["index"])
        latest: dict[str, tuple[tuple[int, int], dict]] = {}
        for (game_id, ply, trigger), index in first_index.items():
            rank = (ply, 1 if trigger == "departure" else 0)
            if game_id not in latest or rank > latest[game_id][0]:
                latest[game_id] = (rank, {"trigger": trigger, "ply": ply, "index": index, "gameId": game_id})
        return [moment for _, moment in latest.values()]

    @staticmethod
    def roles(current: dict, historical: dict) -> list[dict]:
        """Current-game players who also played the historical game."""
        found = []
        for color in ("white", "black"):
            for historical_color in ("white", "black"):
                if historical[historical_color]["id"] == current[color]["id"]:
                    opponent = historical["black" if historical_color == "white" else "white"]
                    found.append({"player": current[color], "color": historical_color, "opponent": opponent})
        return found

    def story_card(self, current: dict, moment: dict) -> dict:
        historical, relation, ply, index = moment["game"], moment["relation"], moment["ply"], moment["index"]
        departure = moment["trigger"] == "departure"
        positions, past = current["positions"], historical["positions"]
        anchor = ply - 1 if departure else ply
        same_order = [p["uci"] for p in positions[1:anchor + 1]] == [p["uci"] for p in past[1:index + 1]]
        roles = self.roles(current, historical)
        category = "connection" if relation else "player_history" if roles else "history"

        if len(roles) == 2:
            who, subject = f'{historical["white"]["name"]} and {historical["black"]["name"]} reached this position against each other on {historical["date"]}', "their earlier meeting"
        elif roles:
            role = roles[0]
            who = f'{role["player"]["name"]} reached this position as {role["color"].capitalize()} against {role["opponent"]["name"]} on {historical["date"]}'
            subject = f'{role["player"]["name"]}\'s earlier game'
        else:
            who, subject = f'{historical["white"]["name"]} vs {historical["black"]["name"]} reached this position on {historical["date"]}', "an earlier game"

        if departure:
            played, chosen = past[index + 1], positions[ply]
            historical_mover = historical[side_to_move(past[index])]["name"]
            current_mover = current[side_to_move(positions[ply - 1])]["name"]
            body = f'{who}. There {historical_mover} continued {move_label(index + 1, played["san"])}. Here {current_mover} chose {move_label(ply, chosen["san"])}.'
            title = "Leaving a connected player's line" if category == "connection" else f"Leaving {subject}"
            relevance = f'Both games reached the position after {move_label(ply - 1, positions[ply - 1]["san"])}; this game left that line with {move_label(ply, chosen["san"])}.'
        else:
            body = f'{who}, by a different move order.'
            if category == "connection":
                title = "A connected player's game, reached another way"
            elif len(roles) == 2:
                title = "These two have been here before"
            elif roles:
                title = f'{roles[0]["player"]["name"]} has been here before'
            else:
                title = "A familiar position, a different route"
            relevance = f'The position after {move_label(ply, positions[ply]["san"])} matches the position after {move_label(index, past[index]["san"])} in that game.'

        if relation:
            first, second = (self.players[pid]["name"] if pid in self.players else pid for pid in relation["playerIds"])
            body += f' {first} and {second} have a {relation["confidence"]} {relation["kind"].replace("_", " ")} relationship in this fictional dataset. This does not establish preparation of this move.'

        match = {
            "gameId": historical["id"], "matchedPly": index, "currentPly": anchor,
            "type": "exact_position" if same_order else "transposition",
            # Current-game ply where the lines split; only set once that move is visible.
            "firstDivergencePly": ply if departure else None,
            "relationshipId": relation["id"] if relation else None,
            "evidenceIds": [historical["evidenceId"]] + ([relation["evidenceId"]] if relation else []),
        }
        return {
            "id": f'{current["id"]}:{ply}:{moment["trigger"]}:{historical["id"]}:{index}',
            "category": category, "trigger": moment["trigger"], "triggerPly": ply,
            "title": title, "body": body, "relevance": relevance,
            "evidenceIds": match["evidenceIds"], "match": match, "synthetic": True,
        }
