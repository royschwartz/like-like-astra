// A turn still waiting to be saved must finish under the rules that accepted
// the player's input. The restored game uses the current rules for its next turn.
const legacyGames = new WeakSet();

export const usesLegacyRules = game => legacyGames.has(game);

export function withLegacyRules(game, replay) {
  if (legacyGames.has(game)) return replay();
  legacyGames.add(game);
  try {
    return replay();
  } finally {
    legacyGames.delete(game);
  }
}
