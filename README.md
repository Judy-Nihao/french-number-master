# French Number Master

Live demo: https://french-number-master.vercel.app/

Practice French numbers by reading, writing and listening, or look any number up.

## How to Play

Pick a mode from the sidebar (or the bottom menu on mobile):

- **Number → Spelling** — see a number, type it in French. Accents, hyphens and capitals are forgiven.
- **Spelling → Number** — see the French, type the digits.
- **Listening → Number** — tap play, then pick the number you heard from four choices (keys 1–4 work too). The next question plays when you press Next.
- **Lookup** — type any number to see its French spelling and IPA, and hear it.

Set the practice range (0 to 999,999,999,999,999) and press Apply Changes. After each answer you get the correct number, French spelling, IPA and pronunciation.

While audio is loading or playing, press the square Stop button to cancel. If playback fails, press the audio button to retry; Listening also offers Skip.

## Browser-based Conversion

French numbers follow fixed composition rules — for example, `quatre-vingt-dix-neuf` (99) literally means "four-twenties-nineteen." Integers from 0 to 999,999,999,999,999 can be built recursively by algorithm. All spelling and IPA conversion runs in the browser, without a database or external conversion API. Pronunciation plays a recording from Supabase Storage when one exists, and otherwise uses the browser’s built-in voice.

# French Number Master（中文）

用讀、寫、聽三種方式練習法語數字，也能查詢任意數字。

## 玩法

從側欄（手機為底部選單）選擇模式：

- **Number → Spelling**：看數字，輸入法文拼字。重音、連字號與大小寫不影響對錯。
- **Spelling → Number**：看法文，輸入阿拉伯數字。
- **Listening → Number**：按播放，從四個選項選出聽到的數字（也可按鍵盤 1–4）。按 Next 會自動播下一題。
- **Lookup**：輸入任意數字，查看法文拼字、IPA 並聽發音。

設定練習範圍（0 到 999,999,999,999,999）後按 Apply Changes。每題作答後會顯示正確數字、法文拼字、IPA 與發音。

等待或播放時，可按方形 Stop 按鈕停止。播放失敗後可再按發音鈕重試；聽力題也可按 Skip 換題。

## 在瀏覽器內轉換

法語數字有固定的拼接邏輯，例如 `quatre-vingt-dix-neuf`（99）是由「四個二十」加「十九」組合而成。0 到 999,999,999,999,999 的整數可用演算法遞迴拼出來。拼字與 IPA 轉換都在瀏覽器內完成，不需要資料庫或外部轉換 API；播放發音時，先從 Supabase Storage 下載錄音；沒有錄音就改用瀏覽器語音。
