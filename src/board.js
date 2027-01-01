function getGray(data, width, x, y) {
  const i = (y * width + x) * 4;
  return (
    data[i] * 0.299 +
    data[i + 1] * 0.587 +
    data[i + 2] * 0.114
  );
}

function calculateEdgeScores(data, width, height, horizontal) {
  const length = horizontal ? height : width;
  const crossLength = horizontal ? width : height;
  const scores = [];

  for (let p = 1; p < length - 1; p++) {
    let score = 0;
    const samples = Math.min(300, crossLength);
    const step = crossLength / samples;

    for (let s = 0; s < samples; s++) {
      const cross = Math.floor((s + 0.5) * step);
      const before = horizontal
        ? getGray(data, width, cross, p - 1)
        : getGray(data, width, p - 1, cross);
      const after = horizontal
        ? getGray(data, width, cross, p + 1)
        : getGray(data, width, p + 1, cross);

      score += Math.abs(after - before);
    }

    scores.push({ position: p, score: score / samples });
  }

  return scores;
}

function findPeaks(scores) {
  const sorted = scores
    .filter(item => item.score >= 12)
    .sort((a, b) => a.position - b.position);

  const clusters = [];

  for (const item of sorted) {
    const last = clusters[clusters.length - 1];

    if (last && item.position - last.items[last.items.length - 1].position <= 25) {
      last.items.push(item);
    } else {
      clusters.push({ items: [item] });
    }
  }

  return clusters.map(cluster => {
    const totalScore = cluster.items.reduce((sum, item) => sum + item.score, 0);
    const weightedPosition = cluster.items.reduce(
      (sum, item) => sum + item.position * item.score, 0
    ) / totalScore;

    return {
      position: Math.round(weightedPosition),
      score: Math.max(...cluster.items.map(item => item.score))
    };
  });
}



function findGridCandidates(peaks) {
  const results = [];

  for (let cells = 4; cells <= 15; cells++) {
    for (let a = 0; a + cells < peaks.length; a++) {
      for (let b = a + cells; b < peaks.length; b++) {
        const first = peaks[a];
        const last = peaks[b];
        const gap = (last.position - first.position) / cells;

        if (gap < 20) continue;

        const selected = [first];
        let totalError = 0;
        let totalStrength = first.score;
        let valid = true;
        let previousIndex = a;

        for (let k = 1; k < cells; k++) {
          const expected = first.position + gap * k;
          let nearestIndex = -1;
          let nearestError = Infinity;

          for (let j = previousIndex + 1; j < b; j++) {
            const error = Math.abs(peaks[j].position - expected);
            if (error < nearestError) {
              nearestIndex = j;
              nearestError = error;
            }
          }

          if (nearestIndex < 0 || nearestError > gap * 0.18) {
            valid = false;
            break;
          }

          const nearest = peaks[nearestIndex];
          selected.push(nearest);
          previousIndex = nearestIndex;
          totalError += nearestError / gap;
          totalStrength += nearest.score;
        }

        if (!valid) continue;

        selected.push(last);
        totalStrength += last.score;

        const averageError = totalError / cells;
        const averageStrength = totalStrength / (cells + 1);

        results.push({
          cells,
          lines: selected,
          gap,
          error: averageError,
          strength: averageStrength
        });
      }
    }
  }

  return results;
}

function findBestGrid(horizontalPeaks, verticalPeaks) {
  const horizontalCandidates = findGridCandidates(horizontalPeaks);
  const verticalCandidates = findGridCandidates(verticalPeaks);
  let best = null;

  for (const h of horizontalCandidates) {
    for (const v of verticalCandidates) {
      if (h.cells !== v.cells) continue;

      const ratio = h.gap / v.gap;
      if (ratio < 0.85 || ratio > 1.15) continue;

      const score =
        -h.cells * 10 +
        h.error + v.error +
        Math.abs(Math.log(ratio)) * 2 -
        0.0005 * (h.strength + v.strength);

      if (!best || score < best.score) {
        best = {
          size: h.cells,
          horizontalLines: h.lines,
          verticalLines: v.lines,
          score
        };
      }
    }
  }

  return best;
}

export function detectBoard(imageData, width, height) {
  const horizontalScores = calculateEdgeScores(
    imageData.data, width, height, true
  );
  const verticalScores = calculateEdgeScores(
    imageData.data, width, height, false
  );

  const horizontalLines = findPeaks(horizontalScores);
  const verticalLines = findPeaks(verticalScores);

  const bestGrid = findBestGrid(horizontalLines, verticalLines);
  const grid = bestGrid
    ? {
        size: bestGrid.size,
        horizontalLines: bestGrid.horizontalLines,
        verticalLines: bestGrid.verticalLines
      }
    : null;

  return {
    horizontalLines,
    verticalLines,
    grid
  };
}
