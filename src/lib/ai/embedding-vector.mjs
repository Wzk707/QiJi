/** @param {unknown} value @returns {value is number[]} */
export function hasEmbedding(value) {
  return Array.isArray(value) && value.length === 768
    && value.every(Number.isFinite) && value.some(number => number !== 0);
}
