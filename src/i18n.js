const STORAGE_KEY = 'meowdoku_lang';

export const MESSAGES = {
  en: {
    privacyPolicy: 'Privacy Policy',
    title: 'Meowdoku with AI',
    heading: '🐱 Meowdoku with AI',
    stepsHtml: [
      '① Take a screenshot of the puzzle screen.',
      '② Select that image from [Choose File].',
      '③ Press [Solve].',
    ].join('<br>'),
    solveButton: 'Solve',
    statusInitial: 'Please select a puzzle image first.',
    imageAlt: 'Uploaded puzzle',
    imageLoaded: 'Image loaded. Press Solve to analyze.',
    modelLoading: 'Downloading the AI model for the first time.\nThis may take a while depending on your connection.',
    analyzing: 'AI is analyzing the puzzle image...',
    boardNotFound: 'Could not detect the puzzle board.',
    regionMismatch: (expected, actual) =>
      `Could not read color regions properly. Expected ${expected} regions, but detected ${actual}.`,
    generating: 'AI is generating a response...',
    aiResultHeader: 'AI Image Analysis Result',
    errorPrefix: 'An error occurred during analysis.',
    vlmPrompt: (n) => `
This image is a ${n}-row by ${n}-column puzzle where you place cats.
Inspect the image carefully and explain the following in English:

1. How many rows and columns the grid has
2. How many color-coded regions there are and their characteristics
3. Positions of any cats already placed (row and column)
4. Any parts that are unclear or unreadable

Count rows and columns starting from row 1, column 1 at the top-left.
Do not guess or assert; say so if something cannot be read.
`,
  },
  ja: {
    privacyPolicy: 'プライバシーポリシー',
    title: 'Meowdoku with AI',
    heading: '🐱 Meowdoku with AI',
    stepsHtml: [
      '① パズル画面のスクリーンショットを撮る。',
      '② [ファイルを選択] からその画像を選ぶ。',
      '③ [解析] ボタンを押す。',
    ].join('<br>'),
    solveButton: '解析',
    statusInitial: 'まずパズル画像を選択してください。',
    imageAlt: 'アップロードしたパズル',
    imageLoaded: '画像を読み込みました。解析ボタンを押してください。',
    modelLoading: 'AIモデルを初回ダウンロードしています。\n通信環境によっては時間がかかります。',
    analyzing: 'AIがパズル画像を解析しています……',
    boardNotFound: '盤面を検出できませんでした。',
    regionMismatch: (expected, actual) =>
      `色領域を正しく読み取れませんでした。盤面は${expected}領域のはずですが、${actual}領域検出されました。`,
    generating: 'AIが回答を生成しています……',
    aiResultHeader: 'AIの画像解析結果',
    errorPrefix: '解析中にエラーが発生しました。',
    vlmPrompt: (n) => `
この画像は猫を配置する${n}行${n}列のパズルです。
画像を詳しく確認し、次の情報を日本語で説明してください。

1. マス目が何行何列あるか
2. 色分けされた領域の数と、それぞれの特徴
3. すでに配置されている猫の位置（行と列）
4. 画像が不鮮明で読み取れない部分

行と列は左上を1行1列として数えてください。
推測で断定せず、読み取れない場合はそのように答えてください。
`,
  },
};

export function getLang() {
  const queryLang = new URLSearchParams(window.location.search).get('lang');
  if (queryLang && MESSAGES[queryLang]) return queryLang;

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && MESSAGES[saved]) return saved;

  return 'en';
}

export function t(key, ...args) {
  const locale = getLang();
  const dict = MESSAGES[locale] || MESSAGES.en;
  const value = dict[key] ?? MESSAGES.en[key] ?? '';
  return typeof value === 'function' ? value(...args) : value;
}

export function applyLanguage(lang) {
  const locale = MESSAGES[lang] ? lang : 'en';
  localStorage.setItem(STORAGE_KEY, locale);
  document.documentElement.lang = locale;
  document.title = MESSAGES[locale].title;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    const value = MESSAGES[locale][key] ?? MESSAGES.en[key];
    if (typeof value === 'string') {
      el.textContent = value;
    }
  });

  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.dataset.i18nHtml;
    const value = MESSAGES[locale][key] ?? MESSAGES.en[key];
    if (typeof value === 'string') {
      el.innerHTML = value;
    }
  });

  document.querySelectorAll('[data-i18n-alt]').forEach((el) => {
    const key = el.dataset.i18nAlt;
    const value = MESSAGES[locale][key] ?? MESSAGES.en[key];
    if (typeof value === 'string') {
      el.alt = value;
    }
  });

  document.querySelectorAll('[data-lang-switch]').forEach((btn) => {
    const active = btn.dataset.langSwitch === locale;
    btn.setAttribute('aria-pressed', String(active));
    btn.classList.toggle('is-active', active);
  });
}
