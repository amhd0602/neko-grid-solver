export function solvePuzzle(regions, fixedCats = [], maxSolutions = 2) {
  const n = regions.length;

  if (n === 0 || !regions.every(row => Array.isArray(row) && row.length === n)) {
    throw new Error("盤面は同じ行数・列数の正方形である必要があります。");
  }

  const regionIds = new Set(regions.flat());

  if (regionIds.size !== n) {
    throw new Error(`色領域は${n}個必要ですが、${regionIds.size}個検出されています。`);
  }

  const fixedByRow = new Map();

  for (const { row, col } of fixedCats) {
    if (!Number.isInteger(row) || !Number.isInteger(col) ||
        row < 0 || row >= n || col < 0 || col >= n) {
      throw new Error("既存の猫の位置が盤面の範囲外です。");
    }

    if (fixedByRow.has(row)) {
      throw new Error("同じ行に複数の猫が配置されています。");
    }

    fixedByRow.set(row, col);
  }

  const solutions = [];
  const positions = Array(n).fill(-1);
  const usedCols = new Set();
  const usedRegions = new Set();

  function search(row) {
    if (solutions.length >= maxSolutions) return;

    if (row === n) {
      solutions.push([...positions]);
      return;
    }

    const candidates = fixedByRow.has(row)
      ? [fixedByRow.get(row)]
      : Array.from({ length: n }, (_, col) => col);

    for (const col of candidates) {
      const region = regions[row][col];

      if (usedCols.has(col) || usedRegions.has(region)) continue;

      if (row > 0 && positions[row - 1] !== -1 &&
          Math.abs(col - positions[row - 1]) <= 1) continue;

      positions[row] = col;
      usedCols.add(col);
      usedRegions.add(region);

      search(row + 1);

      positions[row] = -1;
      usedCols.delete(col);
      usedRegions.delete(region);
    }
  }

  search(0);

  return {
    solutions,
    unique: solutions.length === 1,
    hasMultiple: solutions.length >= 2
  };
}
