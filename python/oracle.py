"""Public constructor."""

from labkit.game import UnlockGame


def create_game(exercise="xor-lock", random_bytes=None):
    """Create one fresh game: you are the foundry."""
    return UnlockGame(exercise) if random_bytes is None else UnlockGame(exercise, random_bytes)


__all__ = ["create_game"]
