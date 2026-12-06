# French Number Master

Live demo: https://french-number-master.vercel.app/

A client-side web app for practicing French number spelling and looking up pronunciation.

## Browser-based Conversion

French numbers follow fixed composition rules — for example, `quatre-vingt-dix-neuf` (99) literally means "four-twenties-nineteen." Integers from 0 to 999,999,999,999,999 can be built recursively by algorithm. All spelling and IPA conversion runs in the browser, without a database or external conversion API. Audio playback can request recordings from Supabase Storage.

## Features

- Random number prompts — type the French spelling to answer
- Read French numbers — type the digits to answer
- Customizable practice range (0 to 999,999,999,999,999)
- IPA phonetic transcription
- Look up the French spelling of any number on demand
- Recorded pronunciation with browser text-to-speech fallback
- Desktop exercise sidebar and a fixed bottom exercise menu on mobile

Number → Spelling, Spelling → Number and Lookup are available. Listening → Number is planned and disabled; the mobile menu labels it “Coming soon”. Each exercise keeps its own question and draft when you switch. Spelling → Number accepts plain digits only (leading zeros are fine, so `092` counts as 92) and is checked in the browser against the drawn number. The mobile menu supports keyboard focus, Escape, and outside-click dismissal.

## Speech Technology

Pronunciation first uses public MP3 recordings from Supabase Storage. The app preloads the current practice number, or a lookup number after typing pauses, and retains the current recording for replay. If a recording is unavailable or fails to load, it falls back to the browser's Web Speech API. Playback requires no API key, and the website does not call a paid speech-generation API. Browser voices and quality depend on the device; some voices require a network connection.

## Running Locally

**Requires:** Node.js

```bash
npm install
npm run dev
```

## Tech Stack

React, TypeScript, Vite, Tailwind CSS, Motion, Supabase Storage, and the Web Speech API.

## Checks and Build

```bash
npm run lint   # TypeScript checks
npm run build  # Production build
```

---

# French Number Master（中文）

練習法語數字拼字與查詢發音的前端網站。

## 在瀏覽器內轉換

法語數字有固定的拼接邏輯，例如 `quatre-vingt-dix-neuf`（99）是由「四個二十」加「十九」組合而成。0 到 999,999,999,999,999 的整數可用演算法遞迴拼出來。拼字與 IPA 轉換都在瀏覽器內完成，不需要資料庫或外部轉換 API；播放音訊時則可能從 Supabase Storage 下載錄音。

## 功能

- 隨機出題，輸入對應的法語單字來作答
- 看法語數字，輸入阿拉伯數字作答
- 自訂練習範圍（0 到 999,999,999,999,999）
- 顯示 IPA 國際音標
- 直接查詢任意數字的法語寫法
- 預存發音音檔，搭配瀏覽器朗讀備援
- 桌面題型側欄與手機固定底部選單

目前可用 Number → Spelling、Spelling → Number 與 Lookup；Listening → Number 尚未開放，手機選單標示為「Coming soon」。切換題型時，各題型保留自己的題目與草稿。Spelling → Number 只接受純數字（可有前導零，例如 `092` 視為 92），在瀏覽器內與出題數字比對。手機選單支援鍵盤焦點、Esc 及點擊背景關閉。

## 語音技術

發音優先使用 Supabase Storage 的公開 MP3。網站會預載目前練習題，或在查詢輸入暫停後預載該數字，並保留目前音訊供重播。音檔不可用或載入失敗時，改用瀏覽器的 Web Speech API。播放不需要 API key，網站不呼叫付費語音生成 API。瀏覽器的法語聲音與品質依裝置而異；部分聲音需要網路連線。

## 本地運行

**需求：** Node.js

```bash
npm install
npm run dev
```

## 技術

React、TypeScript、Vite、Tailwind CSS、Motion、Supabase Storage 與 Web Speech API。

## 檢查與打包

```bash
npm run lint   # TypeScript 檢查
npm run build  # 正式打包
```
