// A turn still waiting to be saved must finish under the rules that accepted
// the player's input. The restored game uses the current rules for its next turn.
const replayFormats = new WeakMap();

export const usesLegacyRules = game => (replayFormats.get(game) ?? Infinity) < 2;
export const usesOldClimbingRules = game => (replayFormats.get(game) ?? Infinity) < 3;
export const usesOldHookRules = game => (replayFormats.get(game) ?? Infinity) < 4;
export const usesOldShaftChoices = game => (replayFormats.get(game) ?? Infinity) < 5;
export const usesPreFormat6Rules = game => (replayFormats.get(game) ?? Infinity) < 6;
export const usesOldCreatureChoices = game => (replayFormats.get(game) ?? Infinity) < 7;
export const usesPreFormat8Rules = game => (replayFormats.get(game) ?? Infinity) < 8;
export const usesPreFormat9Rules = game => (replayFormats.get(game) ?? Infinity) < 9;
export const usesPreFormat10Rules = game => (replayFormats.get(game) ?? Infinity) < 10;
export const usesPreFormat11Rules = game => (replayFormats.get(game) ?? Infinity) < 11;
export const usesPreFormat12Rules = game => (replayFormats.get(game) ?? Infinity) < 12;
export const usesPreFormat13Rules = game => (replayFormats.get(game) ?? Infinity) < 13;
export const usesPreFormat14Rules = game => (replayFormats.get(game) ?? Infinity) < 14;
export const usesPreFormat15Rules = game => (replayFormats.get(game) ?? Infinity) < 15;
export const usesPreFormat16Rules = game => (replayFormats.get(game) ?? Infinity) < 16;
export const usesPreFormat17Rules = game => (replayFormats.get(game) ?? Infinity) < 17;
export const usesPreFormat18Rules = game => (replayFormats.get(game) ?? Infinity) < 18;
export const usesPreFormat19Rules = game => (replayFormats.get(game) ?? Infinity) < 19;
export const usesPreFormat20Rules = game => (replayFormats.get(game) ?? Infinity) < 20;
export const usesPreFormat21Rules = game => (replayFormats.get(game) ?? Infinity) < 21;

export function withLegacyRules(game, format, replay) {
  const previous = replayFormats.get(game);
  replayFormats.set(game, format ?? 0);
  try {
    return replay();
  } finally {
    if (previous === undefined) replayFormats.delete(game);
    else replayFormats.set(game, previous);
  }
}
