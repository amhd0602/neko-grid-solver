import { AutoProcessor, AutoModelForVision2Seq, RawImage } from "@huggingface/transformers";
import { solvePuzzle } from "./solver.js";
import { detectBoard } from "./board.js";
import { applyLanguage, getLang, t } from "./i18n.js";

const input = document.getElementById("imageInput");
const button = document.getElementById("solveButton");
const image = document.getElementById("sourceImage");
const status = document.getElementById("status");
const highlight = document.getElementById("highlight");
const progressWrap = document.getElementById("progressWrap");
const progressBar = document.getElementById("progressBar");
const progressPercent = document.getElementById("progressPercent");

function setProgress(percent) {
  if (!progressWrap || !progressBar || !progressPercent) return;
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  progressWrap.style.display = "block";
  progressBar.value = clamped;
  progressPercent.textContent = `${clamped}%`;
}


let selectedFile = null;
let processor = null;
let model = null;

const MODEL_ID = "HuggingFaceTB/SmolVLM-256M-Instruct";

applyLanguage(getLang());

document.querySelectorAll("[data-lang-switch]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyLanguage(btn.dataset.langSwitch);
  });
});

input.addEventListener("change", () => {
  selectedFile = input.files?.[0] || null;
  highlight.style.display = "none";

  if (!selectedFile) {
    button.disabled = true;
    return;
  }

  image.src = URL.createObjectURL(selectedFile);
  button.disabled = false;
  status.textContent = t("imageLoaded");
});

async function loadModel() {
  if (processor && model) return;

  status.textContent = t("modelLoading");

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
  setProgress(5);

  try {
    await loadModel();
    setProgress(30);

    status.textContent = t("analyzing");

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
    const boardCandidates = detectBoard(
      imageData, bitmap.width, bitmap.height
    );
    console.log("検出した横線:", JSON.stringify(boardCandidates.horizontalLines));
    console.log("検出した縦線:", JSON.stringify(boardCandidates.verticalLines));
    console.log("自動判定した盤面:", boardCandidates.grid);


    if (!boardCandidates.grid) {
      throw new Error(t("boardNotFound"));
    }

    const grid = boardCandidates.grid;
    const n = grid.size;
    const xLines = grid.verticalLines.map(v => v.position);
    const yLines = grid.horizontalLines.map(v => v.position);

    const sx = xLines[0];
    const sy = yLines[0];
    const sw = xLines[n] - sx;
    const sh = yLines[n] - sy;

    console.log("検出した盤面サイズ:", n);
    console.log("盤面境界:", { sx, sy, sw, sh });

    const colors = [];

    for (let row = 0; row < n; row++) {
      const line = [];

      for (let col = 0; col < n; col++) {
        const samples = [];

        for (const dy of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          for (const dx of [0.2, 0.35, 0.5, 0.65, 0.8]) {
            const x = Math.round(
              xLines[col] + (xLines[col + 1] - xLines[col]) * dx
            );
            const y = Math.round(
              yLines[row] + (yLines[row + 1] - yLines[row]) * dy
            );

            const i = (y * bitmap.width + x) * 4;
            const rgb = [
              imageData.data[i],
              imageData.data[i + 1],
              imageData.data[i + 2]
            ];

            samples.push(rgb.map(v => Math.round(v / 8)));
          }
        }

        const counts = new Map();

        for (const color of samples) {
          const key = color.join(",");
          counts.set(key, (counts.get(key) || 0) + 1);
        }

        const majority = [...counts.entries()]
          .sort((a, b) => b[1] - a[1])[0][0];

        line.push(majority);
      }

      colors.push(line);
    }

    console.log("各マスの色データ:", JSON.stringify(colors));

    const regions = Array.from(
      { length: n },
      () => Array(n).fill(-1)
    );

    let regionCount = 0;

    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (regions[row][col] !== -1) continue;

        const color = colors[row][col];
        const stack = [[row, col]];
        regions[row][col] = regionCount;

        while (stack.length > 0) {
          const [r, c] = stack.pop();

          for (const [nr, nc] of [
            [r - 1, c],
            [r + 1, c],
            [r, c - 1],
            [r, c + 1]
          ]) {
            if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
            if (regions[nr][nc] !== -1) continue;
            if (colors[nr][nc] !== color) continue;

            regions[nr][nc] = regionCount;
            stack.push([nr, nc]);
          }
        }

        regionCount++;
      }
    }

    console.log("色領域の数:", regionCount);
    console.log("各マスの領域番号:", JSON.stringify(regions));

    if (regionCount !== n) {
      throw new Error(t("regionMismatch", n, regionCount));
    }

    setProgress(55);
    const solveResult = solvePuzzle(regions);
    const solutions = solveResult.solutions;

    console.log("解答数:", solutions.length);

    document.querySelectorAll(".solution-marker").forEach(
      el => el.remove()
    );

    if (solutions.length > 0) {
      const preview = document.getElementById("preview");
      const solution = solutions[0];

      solution.forEach((col, row) => {
        const left = xLines[col];
        const right = xLines[col + 1];
        const top = yLines[row];
        const bottom = yLines[row + 1];

        const marker = document.createElement("div");
        marker.className = "solution-marker";
        marker.style.cssText = `
          position: absolute;
          box-sizing: border-box;
          display: flex;
          align-items: center;
          justify-content: center;
          left: ${left / bitmap.width * 100}%;
          top: ${top / bitmap.height * 100}%;
          width: ${(right - left) / bitmap.width * 100}%;
          height: ${(bottom - top) / bitmap.height * 100}%;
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

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(sw);
    canvas.height = Math.round(sh);

    canvas.getContext("2d").drawImage(
      bitmap,
      sx, sy, sw, sh,
      0, 0, canvas.width, canvas.height
    );

    const rawImage = RawImage.fromCanvas(canvas);

    const prompt = t("vlmPrompt", n);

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

    setProgress(78);
    const inputs = await processor(text, [rawImage], { do_image_splitting: false });

    console.log("AI生成開始");
    status.textContent = t("generating");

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

    setProgress(100);
    status.textContent = t("aiResultHeader") + "\n\n" + parseModelOutput(answer);

  } catch (error) {
    console.error(error);
    status.textContent =
      t("errorPrefix") + "\n" +
      (error?.message || String(error));
  } finally {
    button.disabled = false;
  }
}

button.addEventListener("click", analyzeImage);
