import { AutoProcessor, AutoModelForVision2Seq, RawImage } from "@huggingface/transformers";

const input = document.getElementById("imageInput");
const button = document.getElementById("solveButton");
const image = document.getElementById("sourceImage");
const status = document.getElementById("status");
const highlight = document.getElementById("highlight");

let selectedFile = null;
let processor = null;
let model = null;

const MODEL_ID = "HuggingFaceTB/SmolVLM-256M-Instruct";

input.addEventListener("change", () => {
  selectedFile = input.files?.[0] || null;
  highlight.style.display = "none";

  if (!selectedFile) {
    button.disabled = true;
    return;
  }

  image.src = URL.createObjectURL(selectedFile);
  button.disabled = false;
  status.textContent = "画像を読み込みました。解析ボタンを押してください。";
});

async function loadModel() {
  if (processor && model) return;

  status.textContent =
    "AIモデルを初回ダウンロードしています。\n通信環境によっては時間がかかります。";

  const options = {
    dtype: "q8",
    device: "wasm"
  };

  processor = await AutoProcessor.from_pretrained(MODEL_ID);
  model = await AutoModelForVision2Seq.from_pretrained(
    MODEL_ID,
    options
  );
}

function parseModelOutput(output) {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    return output.map(item => item.generated_text || item.text || "").join("\n");
  }
  return JSON.stringify(output);
}

async function analyzeImage() {
  if (!selectedFile) return;

  button.disabled = true;
  highlight.style.display = "none";

  try {
    await loadModel();

    status.textContent = "AIがパズル画像を解析しています……";

    const bitmap = await createImageBitmap(selectedFile);

    // 盤面の自動検出用：画像全体の色分布を調べる
    const diagnosticCanvas = document.createElement("canvas");
    diagnosticCanvas.width = bitmap.width;
    diagnosticCanvas.height = bitmap.height;
    const diagnosticCtx = diagnosticCanvas.getContext("2d", {
      willReadFrequently: true
    });
    diagnosticCtx.drawImage(bitmap, 0, 0);

    const imageData = diagnosticCtx.getImageData(
      0, 0, bitmap.width, bitmap.height
    );
    const rowCounts = new Array(bitmap.height).fill(0);
    const colCounts = new Array(bitmap.width).fill(0);

    for (let y = 0; y < bitmap.height; y++) {
      for (let x = 0; x < bitmap.width; x++) {
        const i = (y * bitmap.width + x) * 4;
        const r = imageData.data[i];
        const g = imageData.data[i + 1];
        const b = imageData.data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);

        if (max - min >= 35 && max < 245 && min > 35) {
          rowCounts[y]++;
          colCounts[x]++;
        }
      }
    }

    console.log("画像全体のサイズ:", bitmap.width, bitmap.height);
    function findRanges(counts, threshold) {
      const ranges = [];
      let start = -1;
      for (let i = 0; i <= counts.length; i++) {
        const active = i < counts.length && counts[i] > threshold;
        if (active && start === -1) start = i;
        if (!active && start !== -1) {
          ranges.push([start, i - 1]);
          start = -1;
        }
      }
      return ranges;
    }

    console.log("盤面候補の縦範囲:",
      JSON.stringify(findRanges(rowCounts, bitmap.width * 0.15)));
    console.log("盤面候補の横範囲:",
      JSON.stringify(findRanges(colCounts, bitmap.height * 0.15)));

    const canvas = document.createElement("canvas");
    const sx = 42;
    const sy = 890;
    const sw = 1206;
    const sh = 1206;

    canvas.width = sw;
    canvas.height = sh;
    canvas.getContext("2d").drawImage(
      bitmap,
      sx, sy, sw, sh,
      0, 0, sw, sh
    );
    const rawImage = RawImage.fromCanvas(canvas);

    // 9×9盤面の各マス中央の色を取得する（診断用）
    const ctx = canvas.getContext("2d");
    const colors = [];
    const gridLeft = -5;
    const gridTop = -5;
    const gridWidth = 1215;
    const gridHeight = 1215;

    for (let row = 0; row < 9; row++) {
      const line = [];
      for (let col = 0; col < 9; col++) {
        const samples = [];
        for (const dy of [0.15, 0.325, 0.5, 0.675, 0.85]) {
          for (const dx of [0.15, 0.325, 0.5, 0.675, 0.85]) {
            const x = Math.round(gridLeft + gridWidth * (col + dx) / 9);
            const y = Math.round(gridTop + gridHeight * (row + dy) / 9);
            const pixel = ctx.getImageData(x, y, 1, 1).data;
            samples.push([pixel[0], pixel[1], pixel[2]]);
          }
        }
        const counts = new Map();
        for (const color of samples) {
          const key = color.join(",");
          counts.set(key, (counts.get(key) || 0) + 1);
        }
        const majority = [...counts.entries()]
          .sort((a, b) => b[1] - a[1])[0][0];
        line.push(majority.split(",").map(Number));
      }
      colors.push(line);
    }
    console.log("9×9マスの色データ:", JSON.stringify(colors));

    // 同じ色で上下左右につながるマスを領域として分類
    const regions = Array.from({ length: 9 }, () => Array(9).fill(-1));
    let regionCount = 0;

    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        if (regions[row][col] !== -1) continue;

        const color = colors[row][col].join(",");
        const stack = [[row, col]];
        regions[row][col] = regionCount;

        while (stack.length > 0) {
          const [r, c] = stack.pop();
          const neighbors = [
            [r - 1, c], [r + 1, c],
            [r, c - 1], [r, c + 1]
          ];

          for (const [nr, nc] of neighbors) {
            if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
            if (regions[nr][nc] !== -1) continue;
            if (colors[nr][nc].join(",") !== color) continue;

            regions[nr][nc] = regionCount;
            stack.push([nr, nc]);
          }
        }

        regionCount++;
      }
    }

    console.log("色領域の数:", regionCount);
    console.log("各マスの領域番号:", JSON.stringify(regions));

    // 各行・各列・各色領域に猫を1匹ずつ配置する
    // 猫同士は斜めを含めて隣接しない
    const solutions = [];

    function solve(row, usedCols, usedRegions, positions) {
      if (row === 9) {
        solutions.push([...positions]);
        return;
      }

      for (let col = 0; col < 9; col++) {
        const region = regions[row][col];

        if (usedCols.has(col)) continue;
        if (usedRegions.has(region)) continue;

        // 直前の行の猫と斜め・横に隣接しない
        if (positions.length > 0 &&
            Math.abs(col - positions[row - 1]) <= 1) {
          continue;
        }

        usedCols.add(col);
        usedRegions.add(region);
        positions.push(col);

        solve(row + 1, usedCols, usedRegions, positions);

        positions.pop();
        usedCols.delete(col);
        usedRegions.delete(region);
      }
    }

    solve(0, new Set(), new Set(), []);

    console.log("解答数:", solutions.length);

    // 解答マスを元画像上に重ねて表示
    document.querySelectorAll(".solution-marker").forEach(el => el.remove());

    if (solutions.length > 0) {
      const preview = document.getElementById("preview");
      const solution = solutions[0];
      const cellWidth = gridWidth / 9;
      const cellHeight = gridHeight / 9;

      solution.forEach((col, row) => {
        const marker = document.createElement("div");
        marker.className = "solution-marker";

        marker.style.cssText = `
          position: absolute;
          box-sizing: border-box;
          display: flex;
          align-items: center;
          justify-content: center;
          left: ${(sx + col * cellWidth) / bitmap.width * 100}%;
          top: ${(sy + row * cellHeight) / bitmap.height * 100}%;
          width: ${cellWidth / bitmap.width * 100}%;
          height: ${cellHeight / bitmap.height * 100}%;
          border: 3px solid #ff3030;
          background: rgba(255, 220, 0, 0.4);
          color: #b00000;
          font-size: 18px;
          font-weight: bold;
          pointer-events: none;
          z-index: 5;
        `;

        marker.textContent = "🐱";
        preview.appendChild(marker);
      });
    }
    console.log(
      "解答位置（行,列）:",
      JSON.stringify(
        solutions.map(solution =>
          solution.map((col, row) => [row + 1, col + 1])
        )
      )
    );

    const prompt = `
この画像は猫を配置する9行9列のパズルです。
画像を詳しく確認し、次の情報を日本語で説明してください。

1. マス目が何行何列あるか
2. 色分けされた領域の数と、それぞれの特徴
3. すでに配置されている猫の位置（行と列）
4. 画像が不鮮明で読み取れない部分

行と列は左上を1行1列として数えてください。
推測で断定せず、読み取れない場合はそのように答えてください。
`;

    const messages = [{
      role: "user",
      content: [
        { type: "image" },
        { type: "text", text: prompt }
      ]
    }];

    const text = processor.apply_chat_template(messages, {
      add_generation_prompt: true
    });

    console.log("processor:", processor);
    console.log("image_processor:", processor.image_processor);
    console.log("image processor config:", processor.image_processor.config);
    console.log("max_image_size:", processor.image_processor.max_image_size);
    console.log("size:", processor.image_processor.size);
    console.log("do_image_splitting:", processor.image_processor.do_image_splitting);
    console.log("tokenizer:", processor.tokenizer);
    console.log("canvas:", canvas.width, canvas.height);

    console.log("画像処理単独テスト開始");
    const imageInputs = await processor.image_processor(
      [rawImage],
      { do_image_splitting: false, return_row_col_info: true }
    );
    console.log("画像処理単独テスト成功:", imageInputs);

    const inputs = await processor(text, [rawImage], { do_image_splitting: false });

    console.log("AI生成開始");
    status.textContent = "AIが回答を生成しています……";

    const result = await model.generate({
      ...inputs,
      max_new_tokens: 256,
      do_sample: false
    });

    console.log("AI生成完了:", result);

    console.log("入力トークン形状:", inputs.input_ids.dims);
    console.log("生成結果の形状:", result.dims);
    const answer = processor.batch_decode(
      result.slice(null, [inputs.input_ids.dims.at(-1), null]),
      { skip_special_tokens: true }
    );
    console.log("文章への変換結果:", answer);

    status.textContent =
      "AIの画像解析結果\n\n" + parseModelOutput(answer);

  } catch (error) {
    console.error(error);
    status.textContent =
      "解析中にエラーが発生しました。\n" +
      (error?.message || String(error));
  } finally {
    button.disabled = false;
  }
}

button.addEventListener("click", analyzeImage);
