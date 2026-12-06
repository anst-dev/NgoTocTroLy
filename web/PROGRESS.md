# PROGRESS — Ngô Tộc AI Web App / PWA (nhánh `feat/web-app`)

**PHẦN CƠ BẢN ĐÃ XONG** (06/12/2026: typecheck 0 lỗi · 210/210 test · build PWA · review 0 P0). **ĐANG LÀM TIẾP:** W7 Responsive 3 cấp (Compact/Medium/Expanded) + W8 Bot đóng góp thông tin dòng họ — xem mục trạng thái cuối mục 3. TỰ-TEST ẢNH ĐÃ CHẠY: phát hiện + sửa 2 lỗi P0 (crash store mảng khi gửi đóng góp — 791e58b; thẻ cây thiếu tọa độ left/top — dd70fb4). Cron: nếu W9 chưa [x] → tiếp tục làm; khi W9 [x] + kiểm chứng xanh → đánh dấu hoàn tất + CronPauseSelf.

> **File này là nguồn chân truth** cho mọi phiên/lượt chạy (kể cả cron mỗi 30 phút) tiếp tục công việc.
> Ngôn ngữ làm việc: **tiếng Việt**. Sau mỗi wave hoàn tất: kiểm chứng xanh → `git commit` lên `feat/web-app` (KHÔNG push) → cập nhật lại các ô trạng thái dưới đây.

## 1. Mục tiêu
Port **100% tính năng** ứng dụng Android (`app/`, Kotlin/Compose) sang **Web App/PWA** (`web/`, Vite 8 + React 19 + TypeScript 5.9 strict + CSS thuần), cài được trên iPhone/Android qua trình duyệt (manifest + service worker + splash iOS). Firebase không kết nối được → chạy chế độ cục bộ với **dummy data** (đã có seed). Không đụng thư mục `app/`.

## 2. Lệnh kiểm chứng (chạy trong `web/`)
```bash
npm install            # chỉ khi thiếu node_modules
npx tsc --noEmit -p .  # typecheck strict (noUnusedLocals/noUnusedParameters)
npx vitest run         # toàn bộ test
npm run build          # tsc + vite build (PWA)
npm run dev            # chạy thử tại http://localhost:5173
```

## 3. Trạng thái các wave

> KẾ HOẠCH WAVE 2 (điều phối 2 vòng để đúng phụ thuộc):
> - **Vòng A (song song 6 builder) — HOÀN TẤT, ĐÃ KIỂM CHỨNG TOÀN DỰ ÁN:** typecheck sạch · 181/181 test (21 file): W2b1 Cloud data 15 ✅ · W2b2 Agent 31 ✅ · W2c Rich Cards 12 ✅ · W2d1 UI Chat 9 ✅ · W2d2 UI Tree 7 ✅ · W2a Repository+Controller 28 ✅

> - **Vòng B — HOÀN TẤT:** parity tests 12/12 ✅ (mã thật, khớp Kotlin lần đầu, không nới expect) · W2d3 Shell/Chi họ/App ✅ · TỔNG: 210/210 test (25 file), typecheck sạch, npm run build thành công (PWA manifest + sw.js). TIẾP: W4 Review → W5 E2E → W6 Commit cuối.

- [x] **W0 — Khung dự án** (ĐÃ XONG, đã kiểm chứng): `package.json`, `tsconfig.json`, `vite.config.ts` (PWA manifest+workbox), `index.html` (splash + theme inline), `src/domain/types.ts` (hợp đồng dữ liệu), `src/lib/store.ts` + `utils.ts`, `src/app/contracts.ts` (MỌI interface), `src/app/context.tsx`, `src/styles/tokens.css` (design tokens "Sơn mài & Giấy dó"), `src/styles/fonts.css` + `public/fonts/` (Be Vietnam Pro + Merriweather woff2), `src/ui/prims/index.tsx` (stub API primitives), `src/ui/prims/AncestralHallIcon.tsx` (đã triển khai), `src/ui/cards/index.tsx` (stub API 8 rich cards), `src/test/setup.ts`, `scripts/fetch-fonts.mjs`, `assets-src/icon-master.jpg` (icon AI đã duyệt — đẹp, dùng làm master), `.env.example`.
- [x] **W1a — Domain core** (ĐÃ XONG — typecheck sạch, 20/20 test gồm round-trip 2.922 ngày 2023–2030; GHI CHÚ:resolveRelation(m_bac_ca→m_ong_noi) trả "Gọi bằng Bố / Cha" theo Kotlin r3 con→cha; tree layout m_ong_noi.x=202, m_ba_noi.x=406 do hàng Đời 2 gộp cặp 380px) ← builder 1: `src/domain/lunarCalendar.ts` (← `domain/util/VietnameseLunarCalendar.kt`), `src/domain/kinship.ts` (← `domain/util/KinshipResolver.kt`), `src/domain/treeLayout.ts` (← `ui/tree/FamilyTreeLayout.kt`), `src/domain/seed.ts` (← `data/local/ClanSeedData.kt`) + 4 file test tương ứng `src/domain/*.test.ts`.
- [x] **W1b — UI primitives** (ĐÃ XONG — typecheck sạch, 11/11 test pass; barrel mới src/ui/prims/index.ts, hook useModalA11y, trang preview src/dev/) ← builder 2: toàn bộ `src/ui/prims/` (17 component theo đúng API trong `index.tsx` cũ) + `src/dev/preview.html|tsx` + `src/ui/prims/prims.test.tsx`.
- [x] **W1c — Platform** (ĐÃ XONG — typecheck sạch, 48/48 test pass; tts/recorder/speechRecognition/intents/pwa/theme/viewport/notify + src/test/browser.ts) ← builder 3: `src/platform/{tts,recorder,speechRecognition,intents,pwa,theme,viewport,notify}.ts` + `src/test/browser.ts` + test trong `src/platform/`.
- [x] **W2a — Repository cục bộ + Controller** (ĐÃ XONG — localRepository port ClanRepository+DAO sort, controller port ChatViewModel 806 dòng: welcome/voice .m4a + Web Speech/3 nhánh confirm/direct tools/auth+prefs persist/khôi phục hội thoại ≤50; 28/28 test; GHÉP NỐI: main.tsx gọi attachAgent sau khi tạo Gemini + setPlatformNotifier(controller.notify)) :
- [x] **W2b (phần data) — Cloud Firebase** (ĐÃ XONG — firebaseApp/cloudSync/firebaseAuth, 15/15 test: mapper round-trip, 5 listener + where ALL_CLAN, seed 31 bản ghi, users/{uid} role; ghi chú: cloudSync nên nhận getUid inject từ controller khi ghép) : `src/data/cloudSync.ts` (FirestoreSyncedClanRepository: snapshot listeners 5 collection, pushDocSafely, seedCloudIfEmpty, mapper như FirestoreClanMappers.kt), `src/data/firebaseAuth.ts` (FirebaseClanAuthRepository: Google + email/password, users/{uid} role), `src/data/firebaseApp.ts` (init từ `import.meta.env.VITE_FIREBASE_*`, thiếu → isConfigured=false), `src/agent/geminiRepository.ts` (FirebaseGeminiAiRepository: 8 function declarations, tool executor, fallback model, fallback local), `src/agent/quotaGuard.ts` (AiUsageGuard: 30/ngày, 5/phút, ≥2s, 500 ký tự, 30s/1MB audio, persist `ngotoc_ai_quota_guard`), `src/agent/localAgent.ts` (PlaceholderClanAiRepository — định tuyến keyword→tool CHÍNH XÁC theo AiRepository.kt) + test `src/agent/*.test.ts`, `src/data/*.test.ts`. LƯU Ý: nếu `firebase` không kết nối được lúc dev/E2E thì mọi thứ vẫn chạy cục bộ (dummy data) — bắt buộc try/catch quanh mọi init.
- [x] **W2c — Rich Cards** (ĐÃ XONG — 8 card + RichCardRenderer, 12/12 test, tổng 91 test các phần độc lập vẫn xanh; testId + chuỗi nguyên văn kể cả share body 6 dòng emoji)
- [x] **W2d (phần Chat + Tree) — UI Chat & Sơ đồ cây** (ĐÃ XONG — ChatScreen/VoiceInputBar 9/9 test; TreeScreen canvas pan/zoom/pinch + SVG gia phả + sheet + dialog thêm 7/7 test; typecheck toàn dự án sạch; lưu ý VolumeUp không có trong lucide 1.88 → dùng Volume2). **Còn lại của W2d (W2d3):** src/ui/clan/ (5 mục), src/ui/shell/ (TopBar, NavigationBar/Rail, ProfileAdminSheet, sheet cài PWA), src/main.tsx (App hoàn chỉnh: provider, hash routing /#/chat|tree|clan, applyTheme/applyTextScale/useVisualViewport) + test.
- [x] **W3 — Tài sản PWA** (ĐÃ XONG): `scripts/make-icons.mjs` (sharp cắt từ `assets-src/icon-master.jpg`: icon-192/512, maskable-512 với nền tràn an toàn, apple-touch-icon 180, favicon-32, favicon.svg) → `public/icons/`, `public/splash/*.png` (13 kích thước khớp index.html), kiểm tra `npm run build` sinh `manifest.webmanifest` + `sw.js`. Đã sinh xong (icon-192/512, maskable, apple-touch 180, favicon-32+svg, 13 splash bo góc bóng). firebase.json đã trỏ hosting → web/dist (header no-cache sw.js, immutable woff2).
- [x] **W4 — Review + sửa lỗi** (ĐÃ XONG — reviewer độc lập: 0 P0 · 2 P1 · 4 P2; đã sửa toàn bộ: cloud push đủ 8 đường ghi, preselect nhánh gia phả theo Kotlin, getDoc users/{uid}, persist dữ liệu Cloud xuống localStorage, key điểm dừng Tết; chấp nhận locale giây = dấu chấm).
- [x] **W5 — E2E trình duyệt thật** (ĐÃ XONG — mobile 390×844: chip Giỗ sắp tới → MEMORIAL_CARD Âm-Dương đúng 13/12 & 26/12/2026; Tìm Ông Cuội → MEMBER_CARD "Gọi bằng Chú Ba"; Human-in-the-Loop thêm Ngô Minh Khang → xác nhận → ghi DB + MEMBER_CARD "Gọi bằng Cháu"; Sơ đồ cây 11 node persist; Chi họ 3 ngày giỗ; light mode + chữ lớn 1.18; production preview 4173: boots + chip Mentor → MENTOR_LIST_CARD, 0 lỗi console).
- [x] **W6 — Commit cuối + audit parity** (ĐÃ XONG — checklist parity mục 4 được reviewer đối chiếu + parity tests phủ; mọi wave đã commit trên feat/web-app).
- [x] **W7 — Responsive 3 cấp** (ĐÃ XONG — useWindowSizeClass Compact<600/Medium/Expanded≥1100; rail mở rộng 132px có nhãn; chat 880px; Chi họ đa cột qua variant="grid"; tree padding; 212/212 test; commit 25872f0).
- [x] **W8 — Bot đóng góp thông tin dòng họ** (ĐÃ XONG — tab "Đóng góp" thứ 4; mic nói → NLU tiếng Việt cục bộ/Gemini audio tự điền form; form chuẩn hóa validateDraft; định vị mộ GPS; hàng chờ PENDING localStorage; admin Duyệt ghi vào gia phả / Từ chối; nút "Duyệt đóng góp (N)" trong ProfileSheet; 8 test NLU + 4 store + 8 màn hình; checkpoint 341982d + fix song song).
- [ ] **W9 — 5 phương án tối ưu (tập trung đóng góp mobile)**: (1) Firestore sync hàng chờ `contributions` + rules + duyệt từ xa; (2) ảnh đại diện kèm đóng góp (nén ≤200KB); (3) link mời `#/contribute` chia sẻ Zalo + banner cài PWA; (4) offline-first: gửi khi mất mạng tự đẩy khi online; (5) phỏng vấn hội thoại TTS từng bước cho người lớn tuổi.

## 4. Checklist parity 100% (audit cuối — nguồn: brief Android + mã Kotlin)
Chat-first: 1 màn hình hội thoại; TopBar (logo từ đường, tên + "Xin chào, X", toggle TTS "Đọc/Tắt", nút Hồ sơ); 4 Quick chips (📅 Giỗ sắp tới | 🧧 Lịch chúc Tết | 🤝 Tìm Mentor | 📜 Nghe lịch sử họ Ngô); PTT mic lớn sóng âm (.m4a → giờ là MediaRecorder web, gửi Gemini audio nếu online, fallback trung thực); 8 ui_type rich cards (TEXT, MEMORIAL_CARD ghi nguồn + Maps, MEMBER_CARD xưng hô + Gọi/Zalo, TET_RSVP_CARD Tham gia/Bận/Zalo, MENTOR_LIST_CARD, SUPPORT_CARD badge riêng tư, HISTORY_STORY_CARD bắt buộc dòng "Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)" + nút bài gốc, CONFIRM_WRITE_CARD Human-in-the-Loop); chống bịa đặt (không tìm thấy → trả lời rõ, không suy diễn); 3 tab (Trợ lý AI / Sơ đồ cây / Chi họ) + NavigationRail ≥680px; Sơ đồ cây (canvas pan/zoom 0.5–1.75, chip kết quả tìm kiếm, nhãn Đời, zoom ±/reset, FAB thêm thành viên, sheet chi tiết: xưng hô/giỗ Âm-Dương/tiểu sử/Gọi/Zalo/Maps/Đặt làm tôi/Hỏi AI, danh sách theo đời, dialog thêm gắn quan hệ); Chi họ 5 mục (Ngày giỗ/Chúc Tết/Mentor/Hỗ trợ/Lịch sử, dialog tạo Tết + Hỗ trợ, lọc mentor theo lĩnh vực, lọc tri thức theo chuyên mục, nghe kể chuyện TTS); ProfileAdminSheet (chữ lớn +18%, toggle Admin/Bô lão, chọn 5 danh tính, quick tools draft, Google/Email đăng nhập-đăng ký-đăng xuất, Đồng bộ Cloud, trạng thái 2 tầng + Gemini); Welcome message + AI notice banner + typing indicator + Snackbar; chống hallucination; 2 tầng tách biệt (Tầng 1 ngotoc.vn không bao giờ lộ SĐT Tầng 2 — có test); quota guard 30/ngày-5/phút-2s-500 ký tự-30s/1MB; theme sáng/tối + chữ lớn; mọi chuỗi tiếng Việt GIỐNG HỆT Android.

## 5. Quy tắc làm việc (bắt buộc với mọi builder)
1. **Chỉ sửa file thuộc wave mình** (liệt kê ở trên); lỗi typecheck ở file ngoài phạm vi → bỏ qua (agent khác đang sửa).
2. Port Kotlin → TS: chia nguyên Kotlin `/` = `Math.trunc(a/b)` (phân biệt chỗ dùng `floor`); regex JS thêm cờ `g`; `localeCompare` CẤM (so sánh `<`/`>`); sort JS ổn định; `System.currentTimeMillis()` = `Date.now()`; chuỗi tiếng Việt nguyên văn từng dấu câu.
3. Strict: không `any`, không `@ts-ignore`, không `console.log`, không thêm dependency, không đổi cấu hình (package.json/tsconfig/vite.config).
4. Màu chỉ qua biến `tokens.css`; chữ qua class `.t-*`; min-height (không height cứng); vùng chạm ≥44px; `<button>` thật; CSS Modules; lucide-react KHÔNG có icon `Temple` (dùng `AncestralHallIcon`).
5. Test Vitest + @testing-library/react (`src/test/setup.ts` đã nạp jest-dom). Mock Web API qua `vi.stubGlobal`.
6. Android tham chiếu tại `app/src/main/java/com/example/` + test `app/src/test/java/com/example/` — CHỈ ĐỌC.
7. Xong wave: typecheck + test xanh trong phạm vi → báo cáo (đã tạo/sửa, typecheck, test, nghi ngờ).

## 6. Subagent
- `builder` (GLM-5.3-Flash, thoughtLevel high) — triển khai theo ownership. `reviewer` (cùng model) — chỉ đọc, báo P0/P1/P2 kèm `file:dòng`.
- Nếu Agent tool của phiên không có type `builder`/`reviewer`: tự thực hiện công việc trực tiếp theo đúng phạm vi wave.

## 7. Ghi chú môi trường
- Windows, Git Bash. Workspace: `C:/Users/quhuy/Documents/CANHAN/ý tưởng/NgoTocTroLy` (tên có dấu + khoảng trắng → LUÔN dùng ngoặc kép).
- Đã cài: node 26, npm 11; `web/node_modules` đầy đủ (vite 8.4.1, vitest 5.1.2, tsc 5.9.3, firebase 13.4, @firebase/ai 3.1, lucide-react 1.88, sharp 0.35.6 hoạt động).
- Firebase thật CHƯA cấu hình (`web/.env` không tồn tại) → ứng dụng PHẢI chạy đầy đủ ở chế độ cục bộ; các module Firebase phải nạp động + try/catch để không vỡ khi thiếu env.
- Cron giám sát 30 phút đang hoạt động (automation-7809b539-c2b9-45f8-a5eb-cda7770e4cb7): mỗi lượt kiểm tra phiên chính còn làm việc không (thay đổi file <8 phút / server dev chạy) → nhường; không thì tiếp tục wave kế tiếp theo file này; hết hạn mức → dừng an toàn; hoàn tất → CronPauseSelf.
- Chấp nhận: định dạng giây thoại dùng dấu chấm (toFixed(1)) thay vì theo locale như Kotlin String.format — chủ đích cho nhất quán đa nền tảng.
