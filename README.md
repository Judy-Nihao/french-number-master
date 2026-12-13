# French Number Master

Live demo: https://french-number-master.vercel.app/

A client-side web app for practicing French number spelling and looking up pronunciation.

## Browser-based Conversion

French numbers follow fixed composition rules — for example, `quatre-vingt-dix-neuf` (99) literally means "four-twenties-nineteen." Integers from 0 to 999,999,999,999,999 can be built recursively by algorithm. All spelling and IPA conversion runs in the browser, without a database or external conversion API. Pronunciation plays a recording from Supabase Storage when one exists, and otherwise uses the browser’s built-in voice.

## Features

- Random number prompts — type the French spelling to answer
- Read French numbers — type the digits to answer
- Customizable practice range (0 to 999,999,999,999,999)
- IPA phonetic transcription
- Look up the French spelling of any number on demand
- Recorded pronunciation with browser text-to-speech fallback
- Desktop exercise sidebar and a fixed bottom exercise menu on mobile

Number → Spelling, Spelling → Number and Lookup are available. Listening → Number is planned and disabled; the mobile menu labels it “Coming soon”. Each exercise keeps its own question and draft when you switch. Spelling → Number accepts plain digits only (leading zeros are fine, so `092` counts as 92) and is checked in the browser against the drawn number. The mobile menu supports keyboard focus, Escape, and outside-click dismissal.

# French Number Master（中文）

練習法語數字拼字與查詢發音的前端網站。

## 在瀏覽器內轉換

法語數字有固定的拼接邏輯，例如 `quatre-vingt-dix-neuf`（99）是由「四個二十」加「十九」組合而成。0 到 999,999,999,999,999 的整數可用演算法遞迴拼出來。拼字與 IPA 轉換都在瀏覽器內完成，不需要資料庫或外部轉換 API；播放發音時，先從 Supabase Storage 下載錄音；沒有錄音就改用瀏覽器語音。

## 功能

- 隨機出題，輸入對應的法語單字來作答
- 看法語數字，輸入阿拉伯數字作答
- 自訂練習範圍（0 到 999,999,999,999,999）
- 顯示 IPA 國際音標
- 直接查詢任意數字的法語寫法
- 預存發音音檔，搭配瀏覽器朗讀備援
- 桌面題型側欄與手機固定底部選單

目前可用 Number → Spelling、Spelling → Number 與 Lookup；Listening → Number 尚未開放，手機選單標示為「Coming soon」。切換題型時，各題型保留自己的題目與草稿。Spelling → Number 只接受純數字（可有前導零，例如 `092` 視為 92），在瀏覽器內與出題數字比對。手機選單支援鍵盤焦點、Esc 及點擊背景關閉。
