"""Deterministic history lookup over a small, explicitly fictional corpus.

No production scale or live-data guarantees are made by this fixture engine.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any


def source_date(value: str) -> date:
    """Fixture source timestamps may be dates or ISO timestamps."""
    return datetime.fromisoformat(value.replace("Z", "+00:00")).date() if "T" in value else date.fromisoformat(value)


def same_position(left: dict, right: dict) -> bool:
    # The ingestion contract produces legally normalized en passant fields.
    # Checking the normalized board identity prevents a hash collision match.
    return left["key"] == right["key"] and left["fen"].split()[:4] == right["fen"].split()[:4]


# Shared positions shallower than this are too generic to be a story (every game
# in an opening shares them). A tunable M1 rule; M3 owns evaluated ranking.
MIN_STORY_PLY = 4
CARD_BUDGET = 3
CATEGORY_RANK = {"novelty": 0, "connection": 1, "player_history": 2, "history": 3}


def move_label(ply: int, san: str | None) -> str:
    if ply == 0:
        return "the starting position"
    return f'{(ply + 1) // 2}{"." if ply % 2 else "…"}{san}'


def side_to_move(position: dict) -> str:
    return "white" if position["fen"].split()[1] == "w" else "black"


class ContextEngine:
    def __init__(self, fixture: dict[str, Any], min_story_ply: int = MIN_STORY_PLY):
        self.fixture = fixture
        self.min_story_ply = max(1, min_story_ply)
        self.games = {game["id"]: game for game in fixture["games"]}
        self.evidence = {item["id"]: item for item in fixture["evidence"]}
        self.players = {game[color]["id"]: game[color] for game in fixture["games"] for color in ("white", "black")}

    def eligible_games(self, current: dict, as_of: date, perspective: str) -> list[dict]:
        historical = []
        for game in self.games.values():
            if game["id"] == current["id"] or source_date(game["date"]) >= as_of:
                continue
            evidence = self.evidence.get(game["evidenceId"])
            if evidence is None:
                continue
            if perspective == "as_known_then" and source_date(evidence["publishedAt"]) >= as_of:
                continue
            historical.append(game)
        return sorted(historical, key=lambda item: (item["date"], item["id"]), reverse=True)

    def relationship(self, current: dict, historical: dict, as_of: date, perspective: str) -> dict | None:
        current_players = {current["white"]["id"], current["black"]["id"]}
        historical_players = {historical["white"]["id"], historical["black"]["id"]}
        played_on = source_date(current["date"])
        for relation in sorted(self.fixture["relationships"], key=lambda item: item["id"]):
            first, second = relation["playerIds"]
            connects = (first in current_players and second in historical_players) or (second in current_players and first in historical_players)
            if not connects or first == second:
                continue
            if source_date(relation["validFrom"]) > played_on:
                continue
            if relation["validTo"] is not None and source_date(relation["validTo"]) < played_on:
                continue
            evidence = self.evidence.get(relation["evidenceId"])
            if evidence is None:
                continue
            if perspective == "as_known_then" and (source_date(relation["knownFrom"]) >= as_of or source_date(evidence["publishedAt"]) >= as_of):
                continue
            return relation
        return None

    @staticmethod
    def occurrences(game: dict, position: dict) -> list[int]:
        return [index for index, candidate in enumerate(game["positions"]) if same_position(candidate, position)]

    def query(self, game_id: str, ply: int, as_of: date, perspective: str) -> dict:
        current = self.games[game_id]
        position = current["positions"][ply]
        eligible = self.eligible_games(current, as_of, perspective)
        matches: list[dict] = []
        next_moves: dict[str, dict] = {}
        sample_games: set[str] = set()
        seen_moves: set[tuple[str, str]] = set()
        current_prefix = [item["uci"] for item in current["positions"][1:ply + 1]]

        for historical in eligible:
            occurrence_indices = self.occurrences(historical, position)
            if not occurrence_indices:
                continue
            sample_games.add(historical["id"])
            relation = self.relationship(current, historical, as_of, perspective)
            for index in occurrence_indices:
                historical_prefix = [item["uci"] for item in historical["positions"][1:index + 1]]
                match = {
                    "gameId": historical["id"], "matchedPly": index, "currentPly": ply,
                    "type": "exact_position" if current_prefix == historical_prefix else "transposition",
                    # This match is anchored at the currently visible position.
                    # No continuation is visible yet. Different earlier move
                    # orders are a transposition, not a continuation divergence.
                    "firstDivergencePly": None,
                    "relationshipId": relation["id"] if relation else None,
                    "evidenceIds": [historical["evidenceId"]] + ([relation["evidenceId"]] if relation else []),
                }
                matches.append(match)
                if index + 1 >= len(historical["positions"]):
                    continue
                continuation = historical["positions"][index + 1]
                move_key = (historical["id"], continuation["uci"])
                if move_key in seen_moves:
                    continue
                seen_moves.add(move_key)
                stat = next_moves.setdefault(continuation["uci"], {"san": continuation["san"], "uci": continuation["uci"], "games": 0, "white": 0, "draws": 0, "black": 0})
                stat["games"] += 1
                result_field = {"1-0": "white", "0-1": "black", "1/2-1/2": "draws"}.get(historical["result"])
                if result_field:
                    stat[result_field] += 1

        matches.sort(key=lambda item: (item["relationshipId"] is None, item["gameId"], item["matchedPly"]))
        cards = [self.story_card(current, moment, as_of, perspective) for moment in self.story_moments(current, ply, eligible, as_of, perspective)]

        novelty = self.first_novelty(current, ply, eligible)
        if novelty is not None:
            cards.append({
                "id": f'{game_id}:novelty:{novelty}', "category": "novelty", "trigger": "novelty", "triggerPly": novelty,
                "title": "First seen in this fixture corpus",
                "body": f'{move_label(novelty, current["positions"][novelty]["san"])} is the first move here without an earlier matching continuation among {len(eligible)} eligible fictional games. This is not a claim about chess theory.',
                "relevance": f'Historical games and source dates are filtered before {as_of.isoformat()}.',
                "evidenceIds": [game["evidenceId"] for game in eligible], "match": None, "synthetic": True,
            })

        # The feed shows the most recent moments first; at the same ply a novelty
        # outranks a connection, which outranks player history, then plain history.
        cards.sort(key=lambda card: (-card["triggerPly"], CATEGORY_RANK[card["category"]], card["id"]))
        return {
            "version": 1, "gameId": game_id, "visiblePly": ply, "asOf": as_of.isoformat(), "perspective": perspective,
            "position": position, "cards": cards[:CARD_BUDGET], "matches": matches,
            "nextMoves": sorted(next_moves.values(), key=lambda item: (-item["games"], item["san"])),
            "sampleSize": len(sample_games), "coverage": self.fixture["coverage"],
            "playerSurprise": {"status": "insufficient_history", "label": "Not enough history to judge this player's surprise."},
        }

    def story_moments(self, current: dict, visible_ply: int, eligible: list[dict], as_of: date, perspective: str) -> list[dict]:
        """Latest story moment per historical game, using only plies up to visible_ply.

        A transposition moment fires when a historical game reaches the current
        position without having shared the previous one. A departure moment fires
        when the current game leaves a position the historical game continued from,
        but only for games involving a current participant or a documented
        relationship. A moment depends only on plies up to its trigger, so a card
        never changes as the cursor moves forward and disappears on backward scrub.
        """
        positions = current["positions"]
        moments = []
        for historical in eligible:
            relation = self.relationship(current, historical, as_of, perspective)
            personal = bool(self.roles(current, historical)) or relation is not None
            latest = None
            for ply in range(self.min_story_ply, visible_ply + 1):
                for index in self.occurrences(historical, positions[ply]):
                    if index == 0 or not same_position(historical["positions"][index - 1], positions[ply - 1]):
                        latest = {"trigger": "transposition", "ply": ply, "index": index, "game": historical, "relation": relation}
                        break
                if not personal or ply - 1 < self.min_story_ply:
                    continue
                for index in self.occurrences(historical, positions[ply - 1]):
                    if index + 1 < len(historical["positions"]) and not same_position(historical["positions"][index + 1], positions[ply]):
                        latest = {"trigger": "departure", "ply": ply, "index": index, "game": historical, "relation": relation}
                        break
            if latest:
                moments.append(latest)
        return moments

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

    def story_card(self, current: dict, moment: dict, as_of: date, perspective: str) -> dict:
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

    def first_novelty(self, current: dict, visible_ply: int, eligible: list[dict]) -> int | None:
        if not eligible:
            return None
        for ply in range(1, visible_ply + 1):
            before, after = current["positions"][ply - 1:ply + 1]
            found = False
            for historical in eligible:
                for index in self.occurrences(historical, before):
                    if index + 1 < len(historical["positions"]) and same_position(historical["positions"][index + 1], after) and historical["positions"][index + 1]["uci"] == after["uci"]:
                        found = True
                        break
                if found:
                    break
            if not found:
                return ply
        return None
