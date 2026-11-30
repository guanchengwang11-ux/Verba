// Chinese prose may follow a link without a space. Keep ASCII URI syntax
// and percent escapes intact, and stop at Chinese sentence delimiters.
export const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"'，。！？；：、）】》〉”’]+/giu;
