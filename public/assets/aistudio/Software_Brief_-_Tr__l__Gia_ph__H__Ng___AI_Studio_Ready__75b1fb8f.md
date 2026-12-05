# SOFTWARE BRIEF: NGÔ TỘC AI (ANDROID — CHAT & VOICE FIRST)

> **Mục đích tài liệu:** Đặc tả kỹ thuật và sản phẩm được thiết kế tối ưu để đưa trực tiếp vào **AI App Studio** (Google AI Studio, Firebase Studio, Android Studio Gemini, Cursor...) nhằm sinh mã nguồn nhanh, chính xác và có cấu trúc.

---

## 1. Tổng quan dự án (Project Overview)

* **Tên ứng dụng:** Ngô Tộc AI (Trợ lý Gia phả & Lịch sử Họ Ngô)
* **Nền tảng mục tiêu:** Android (Min SDK 26 / Android 8.0+, Target SDK 35)
* **Triết lý thiết kế:** **Chat-first & Voice-first** (1 màn hình hội thoại trung tâm, ưu tiên thao tác bấm giữ nói cho người lớn tuổi, trả về thẻ giao diện động **Rich Cards** thay cho các màn hình CRUD truyền thống).
* **Nguồn dữ liệu 2 tầng:**
  1. **Tầng Đại tộc (Public RAG):** Đồng bộ tri thức công khai từ cổng thông tin `https://ngotoc.vn/` (Lịch sử họ Ngô, Đại phả, Danh nhân, Di tích thờ tự, Thông báo dòng họ).
  2. **Tầng Chi họ nhỏ (Private DB):** Cơ sở dữ liệu nội bộ riêng tư của nhánh họ Ngô gia đình (thành viên, người đã khuất, ngày giỗ Âm lịch, lịch chúc Tết, Mentor, Vòng tròn hỗ trợ).

---

## 2. Tech Stack đề xuất cho AI App Studio

* **Android Client:**
  * **Ngôn ngữ & UI:** Kotlin, Jetpack Compose (Material 3), Coroutines + StateFlow.
  * **Kiến trúc:** MVVM + Clean Architecture tối giản (dễ sinh code và bảo trì).
  * **Voice (STT/TTS):** Android `MediaRecorder` (gửi audio `.m4a` trực tiếp lên Gemini Multimodal API để nhận diện chuẩn giọng địa phương & tên riêng) + Android `TextToSpeech` (tiếng Việt) để đọc phản hồi.
  * **Thông báo & Điều hướng:** Firebase Cloud Messaging (FCM) cho nhắc lịch giỗ; Android Implicit Intents để mở Google Maps (chỉ đường mộ/từ đường), Gọi điện, Mở Zalo.
* **AI & Backend:**
  * **LLM Core:** Gemini API (`gemini-2.5-flash` cho tốc độ phản hồi nhanh & xử lý Audio đầu vào trực tiếp) hỗ trợ **Function Calling (Tools)** và **Structured Outputs (JSON)**.
  * **Database & Auth:** Supabase (PostgreSQL + `pgvector` cho RAG dữ liệu `ngotoc.vn`) hoặc Firebase (Firestore + Cloud Functions).
  * **Xử lý Lịch Âm:** Thư viện chuyển đổi Âm–Dương lịch (chạy trên Backend/Cloud Function) để tự động sinh ngày Dương tương ứng cho các ngày giỗ hằng năm.

---

## 3. Cấu trúc dữ liệu cốt lõi (Data Models)

AI Studio sử dụng các schema sau để khởi tạo Database và Kotlin Data Classes:

### 3.1. Bảng `members` (Thành viên & Người đã khuất)
```json
{
  "id": "uuid",
  "full_name": "Ngô Văn A",
  "aliases": ["Chú Ba", "Ông Cuội"],
  "generation": 4,
  "is_deceased": true,
  "avatar_url": "string",
  "phone": "09xxxxxxxx",
  "zalo_link": "string",
  "location": "Nghệ An",
  "occupation": "Kỹ sư xây dựng",
  "mentor_tags": ["Xây dựng", "Thủ tục đất đai"],
  "is_mentor_available": true,
  "memorial_info": {
    "lunar_day": 15,
    "lunar_month": 7,
    "is_leap_month": false,
    "grave_lat": 18.6795,
    "grave_lng": 105.6813,
    "biography": "Tóm tắt tiểu sử..."
  }
}
```

### 3.2. Bảng `relationships` (Quan hệ gia phả)
```json
{
  "from_member_id": "uuid",
  "to_member_id": "uuid",
  "relation_type": "FATHER | MOTHER | SPOUSE | CHILD"
}
```

### 3.3. Bảng `tet_schedules` (Lịch trình đi chúc Tết)
```json
{
  "id": "uuid",
  "title": "Tuyến chúc Tết sáng Mùng 1",
  "start_time": "2027-02-06T08:00:00+07:00",
  "stops": ["Nhà Ông Nội", "Nhà Bác Cả", "Nhà Chú Hai"],
  "leader_name": "Anh Minh",
  "participants": [{ "member_id": "uuid", "status": "JOINED | DECLINED" }]
}
```

### 3.4. Bảng `support_requests` (Vòng tròn hỗ trợ)
```json
{
  "id": "uuid",
  "title": "Hỗ trợ tìm việc làm kế toán cho cháu Lan",
  "description": "Chi tiết...",
  "visibility": "ALL_CLAN | CORE_ELDERS_ONLY",
  "status": "OPEN | RESOLVED",
  "created_by": "uuid"
}
```

### 3.5. Bảng `ngotoc_knowledge` (RAG từ `ngotoc.vn`)
```json
{
  "id": "uuid",
  "category": "LICH_SU | DAI_PHA | DANH_NHAN | DI_TICH | THONG_BAO",
  "title": "Khái quát lịch sử họ Ngô Việt Nam",
  "content_chunk": "Nội dung đã làm sạch HTML...",
  "source_url": "https://ngotoc.vn/...",
  "embedding": [0.012, -0.045, "..."]
}
```

---

## 4. Đặc tả giao diện Android (UI/UX Contract)

Ứng dụng tập trung vào **1 màn hình chính (`ChatScreen`)** với thiết kế tối giản, chữ to, độ tương phản cao:

1. **Top Bar:** Tên ứng dụng, nút **Bật/Tắt tự động đọc giọng nói (TTS Toggle)**, nút mở nhanh Hồ sơ/Admin.
2. **Message List (`LazyColumn`):** Hiển thị luồng chat giữa người dùng và Trợ lý. Mỗi phản hồi từ AI trả về JSON có trường `ui_type` để Compose tự động render đúng Component:
   * `TEXT`: Bong bóng văn bản thông thường.
   * `MEMORIAL_CARD`: Ảnh thờ, tên, vai vế, ngày giỗ (Âm + Dương năm nay), nút **"Chỉ đường Google Maps"**.
   * `MEMBER_CARD`: Tên, biệt danh, đời thứ, nghề nghiệp, cách xưng hô gợi ý, nút **"Gọi điện"** và **"Nhắn Zalo"**.
   * `TET_RSVP_CARD`: Thời gian, danh sách điểm đến, số người tham gia, nút **"Tham gia" / "Bận"** và nút **"Chia sẻ sang Zalo"**.
   * `MENTOR_LIST_CARD`: Danh sách thẻ Mentor khớp ngành nghề kèm nút liên hệ 1 chạm.
   * `SUPPORT_CARD`: Thẻ thông báo Vòng tròn hỗ trợ (hiển thị badge mức độ riêng tư).
   * `HISTORY_STORY_CARD`: Tiêu đề, đoạn tóm tắt lịch sử họ Ngô, nút **"Nghe kể chuyện (Play Audio)"** và nút **"Đọc bài gốc (ngotoc.vn)"**.
   * `CONFIRM_WRITE_CARD`: Dùng khi Admin cập nhật dữ liệu bằng giọng nói, hiển thị dữ liệu AI trích xuất kèm nút **"Xác nhận lưu" / "Hủy"**.
3. **Quick Action Chips (Thanh cuộn ngang trên ô nhập):**
   * `📅 Giỗ sắp tới` | `🧧 Lịch chúc Tết` | `🤝 Tìm Mentor` | `📜 Nghe lịch sử họ Ngô`
4. **Bottom Input Bar:**
   * Ô nhập văn bản nhỏ gọn bên trái.
   * **Nút Mic lớn (Push-to-Talk)** nổi bật ở giữa/phải, có hiệu ứng sóng âm khi đang giữ để nói.

---

## 5. Đặc tả AI Agent & Function Calling (Tools)

System Prompt cho Gemini Agent phải tuân thủ quy tắc: **Tuyệt đối không bịa đặt ngày giỗ, vai vế hay số điện thoại. Bắt buộc gọi Tool tương ứng để lấy dữ liệu thật.**

| Tên Tool | Tham số đầu vào | Chức năng | `ui_type` trả về |
| :--- | :--- | :--- | :--- |
| `get_upcoming_memorials` | `days_ahead: int` | Quy đổi lịch Âm sang Dương, tìm các ngày giỗ sắp tới | `MEMORIAL_CARD` |
| `find_member_and_relation` | `query_name: string`, `requester_id: string` | Tìm thành viên theo tên hoặc `aliases`, tính cách xưng hô | `MEMBER_CARD` |
| `create_or_get_tet_plan` | `action: "GET" \| "CREATE"`, `details: object` | Lấy danh sách hoặc tạo tuyến chúc Tết từ câu nói | `TET_RSVP_CARD` |
| `search_mentors` | `topic_or_skill: string` | Lọc thành viên có `is_mentor_available = true` theo chuyên môn | `MENTOR_LIST_CARD` |
| `create_support_request` | `title`, `description`, `visibility` | Tạo bản nháp yêu cầu hỗ trợ (trả về thẻ xác nhận trước khi đăng) | `CONFIRM_WRITE_CARD` |
| `search_ngotoc_history` | `query: string`, `category?: string` | Truy vấn Vector DB đồng bộ từ `ngotoc.vn`, luôn kèm `source_url` | `HISTORY_STORY_CARD` |

---

## 6. Quy tắc khai thác dữ liệu `ngotoc.vn`

* **Phạm vi:** Chỉ thu thập bài viết công khai (Lịch sử, Đại phả, Danh nhân, Di tích, Thông báo). Không crawl nội dung yêu cầu đăng nhập.
* **Tần suất:** Chạy script đồng bộ định kỳ (tuần/tháng) với rate-limit nhẹ để không ảnh hưởng máy chủ gốc.
* **Ghi nguồn bắt buộc:** Mọi `HISTORY_STORY_CARD` bắt buộc hiển thị dòng ghi nguồn *"Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)"* và nút mở URL bài gốc.
* **Bảo mật:** Dữ liệu nội bộ chi họ nhỏ (Tầng 2) tách biệt hoàn toàn, không dùng để huấn luyện mô hình công khai.

---

## 7. Hướng dẫn triển khai từng bước trên AI App Studio (Build Prompts)

Khi đưa file này vào AI App Studio, nên yêu cầu AI dựng theo 3 bước (Prompts) để tránh quá tải ngữ cảnh:

1. **Bước 1 (UI & Mock Data):** Yêu cầu AI dựng trước toàn bộ `ChatScreen` bằng Jetpack Compose kèm 7 loại `Rich Card` và nút `Push-to-Talk` sử dụng dữ liệu giả lập (Mock JSON) để chạy thử giao diện ngay trên máy ảo Android.
2. **Bước 2 (Gemini + Voice + Tools):** Tích hợp Gemini API (nhận text & audio), khai báo 6 Function Calling Tools ở Mục 5 và kết nối Android `TextToSpeech`.
3. **Bước 3 (Backend & `ngotoc.vn` Pipeline):** Kết nối Supabase/Firebase thật, viết script Python/Node.js crawl & chunk dữ liệu từ `ngotoc.vn` đưa vào `pgvector`, và bật FCM Push Notification nhắc ngày giỗ.