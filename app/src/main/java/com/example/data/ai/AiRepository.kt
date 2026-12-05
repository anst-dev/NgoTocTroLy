package com.example.data.ai

import com.example.data.repository.ClanRepository
import com.example.domain.model.ChatMessage
import com.example.domain.model.ConfirmWriteState
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.Member
import com.example.domain.model.MemorialInfo
import com.example.domain.model.MessageSender
import com.example.domain.model.PendingWriteAction
import com.example.domain.model.RichCardPayload
import com.example.domain.model.SupportVisibility
import com.example.domain.util.KinshipResolver
import kotlinx.coroutines.delay
import java.io.File

/**
 * Giao diện duy nhất cho mọi lời gọi AI của Ngô Tộc AI.
 * Khi bật Firebase AI Logic, chỉ cần thay PlaceholderClanAiRepository bằng triển khai Firebase.ai
 * mà không cần sửa UI hay ViewModel.
 */
interface AiRepository {
    val isCloudGeminiConnected: Boolean

    suspend fun processTextQuery(
        userText: String,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage

    suspend fun processVoiceAudio(
        audioFile: File,
        durationMillis: Long,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage
}

/**
 * Đặc tả System Prompt và danh sách 6 Tool Declarations chuẩn cho AI Agent Ngô Tộc AI.
 */
object NgoTocAgentContract {
    const val SYSTEM_PROMPT = """
Bạn là Trợ lý Gia phả & Lịch sử Họ Ngô (Ngô Tộc AI), nói tiếng Việt trang trọng, ấm áp, dễ hiểu với người lớn tuổi.
QUY TẮC BẮT BUỘC:
1. Chống bịa đặt dữ liệu: Tuyệt đối không tự bịa ngày giỗ, vai vế, số điện thoại hay tọa độ mộ. Luôn gọi đúng Tool để lấy dữ liệu thật; nếu không có dữ liệu thì trả lời rõ là chưa tìm thấy.
2. Human-in-the-Loop: Mọi thao tác thêm/sửa thành viên, tạo lịch chúc Tết mới hoặc tạo yêu cầu hỗ trợ bắt buộc trả về ui_type = CONFIRM_WRITE_CARD và chỉ ghi cơ sở dữ liệu khi người dùng bấm Xác nhận lưu.
3. Chuẩn hóa Lịch Âm & Biệt danh: Luôn đọc ngày giỗ Âm lịch kèm ngày Dương lịch năm nay đã quy đổi; tìm kiếm thành viên theo cả họ tên và biệt danh (aliases).
4. Bản quyền ngotoc.vn: Mọi HISTORY_STORY_CARD bắt buộc giữ nguyên dòng "Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)" và URL gốc. Tách biệt dữ liệu Tầng 1 (công khai) và Tầng 2 (nội bộ chi họ).
"""

    val TOOL_NAMES: List<String> = listOf(
        "get_upcoming_memorials(days_ahead)",
        "find_member_and_relation(query_name, requester_id)",
        "create_or_get_tet_plan(action, details)",
        "search_mentors(topic_or_skill)",
        "create_support_request(title, description, visibility)",
        "search_ngotoc_history(query, category?)"
    )
}

/**
 * Triển khai AI mẫu cục bộ (khi chưa kích hoạt Firebase AI Logic).
 * Định tuyến câu hỏi vào đúng 6 công cụ dữ liệu thật (Room DB) để bảo đảm chống bịa đặt,
 * đồng thời gắn cờ isSampleAiOutput = true để giao diện hiển thị thông báo rõ ràng.
 */
class PlaceholderClanAiRepository(
    private val clanRepository: ClanRepository
) : AiRepository {

    override val isCloudGeminiConnected: Boolean = false

    private var historyRotationIndex = 0

    override suspend fun processTextQuery(
        userText: String,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        // Mô phỏng độ trễ ngắn tự nhiên để người dùng thấy phản hồi đang xử lý
        delay(280L)
        val trimmed = userText.trim()
        val norm = KinshipResolver.normalizeVietnamese(trimmed)

        return when {
            // 1. Human-in-the-Loop: Tạo yêu cầu Vòng tròn hỗ trợ
            norm.contains("tao ho tro") ||
                norm.contains("tao yeu cau ho tro") ||
                norm.contains("dang ho tro") ||
                norm.contains("can ho tro") -> {
                handleDraftSupportRequest(trimmed, norm, activeMember)
            }

            // 2. Human-in-the-Loop: Thêm / cập nhật thành viên gia phả
            norm.contains("them thanh vien") ||
                norm.contains("cap nhat thanh vien") ||
                norm.contains("them con chau") ||
                norm.contains("ghi gia pha") -> {
                handleDraftUpsertMember(trimmed, activeMember)
            }

            // 3. Human-in-the-Loop: Tạo tuyến chúc Tết mới
            norm.contains("tao lich tet") ||
                norm.contains("tao lich chuc tet") ||
                norm.contains("tao tuyen chuc tet") ||
                norm.contains("them lich chuc tet") -> {
                handleDraftTetSchedule(trimmed, activeMember)
            }

            // 4. Tool 1: get_upcoming_memorials(days_ahead)
            norm.contains("gio") ||
                norm.contains("ngay ky") ||
                norm.contains("mo phan") ||
                norm.contains("cung gio") -> {
                handleUpcomingMemorials(norm, activeMember)
            }

            // 5. Tool 3: create_or_get_tet_plan(action = GET)
            norm.contains("chuc tet") ||
                norm.contains("lich tet") ||
                norm.contains("mung 1") ||
                norm.contains("mung 2") -> {
                handleGetTetPlan()
            }

            // 6. Tool 4: search_mentors(topic_or_skill)
            norm.contains("mentor") ||
                norm.contains("tu van") ||
                norm.contains("chuyen mon") ||
                norm.contains("huong nghiep") ||
                (
                    !norm.contains("so dien thoai") &&
                        !norm.contains("sdt") &&
                        !norm.contains("vai ve") &&
                        !norm.contains("la ai") &&
                        (
                            norm.contains("xay dung") ||
                                norm.contains("ke toan") ||
                                norm.contains("y te") ||
                                norm.contains("cong nghe")
                            )
                    ) -> {
                handleSearchMentors(trimmed, norm)
            }

            // 7. Xem danh sách Vòng tròn hỗ trợ (SUPPORT_CARD)
            norm.contains("vong tron ho tro") ||
                norm.contains("ho tro") ||
                norm.contains("tu sua") -> {
                handleViewSupportRequests(isAdminOrElder)
            }

            // 8. Tool 6: search_ngotoc_history(query, category?) — Tầng 1 ngotoc.vn
            norm.contains("lich su") ||
                norm.contains("ngo quyen") ||
                norm.contains("bach dang") ||
                norm.contains("duong lam") ||
                norm.contains("ngo si lien") ||
                norm.contains("dai pha") ||
                norm.contains("danh nhan") ||
                norm.contains("di tich") ||
                norm.contains("ngotoc") ||
                norm.contains("thong bao") -> {
                handleSearchHistory(trimmed, norm)
            }

            // 9. Tool 2: find_member_and_relation(query_name, requester_id)
            else -> {
                handleFindMemberOrFallback(trimmed, norm, activeMember)
            }
        }
    }

    override suspend fun processVoiceAudio(
        audioFile: File,
        durationMillis: Long,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        delay(300L)
        val sizeKb = (audioFile.length() / 1024L).coerceAtLeast(1L)
        val seconds = (durationMillis / 1000.0)
        val formattedSec = String.format("%.1f", seconds)

        // Luôn trung thực: không bịa nội dung phiên âm khi chưa có Gemini Audio qua Firebase AI Logic
        val noticeText = buildString {
            append("Đã ghi âm tệp giọng nói .m4a (${formattedSec}s • ${sizeKb} KB). ")
            append("Tính năng nghe hiểu giọng nói địa phương trực tiếp bằng Gemini yêu cầu bật Firebase AI Logic. ")
            append("Trong chế độ AI mẫu cục bộ, mời bác/anh chị chọn 1 trong 4 nút gợi ý nhanh hoặc gõ câu hỏi (ví dụ: \"Tìm Chú Ba\", \"Giỗ sắp tới\", \"Tạo yêu cầu hỗ trợ…\").")
        }
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = noticeText,
            speechText = "Đã ghi âm tệp giọng nói dài $formattedSec giây. Để trợ lý Gemini nghe hiểu trực tiếp tệp âm thanh, vui lòng bật Firebase AI Logic. Hiện bạn có thể chọn các nút gợi ý nhanh ở bên dưới.",
            payload = RichCardPayload.TextOnly,
            toolUsed = "voice_m4a_capture (chờ Firebase AI Logic)",
            isSampleAiOutput = true
        )
    }

    private suspend fun handleUpcomingMemorials(norm: String, activeMember: Member?): ChatMessage {
        val daysAhead = when {
            norm.contains("ca nam") || norm.contains("tat ca") || norm.contains("365") -> 366
            norm.contains("thang") || norm.contains("60") -> 60
            else -> 45
        }
        val upcoming = clanRepository.getUpcomingMemorials(daysAhead, activeMember?.id)
        if (upcoming.isEmpty()) {
            val allYear = clanRepository.getUpcomingMemorials(366, activeMember?.id)
            return if (allYear.isEmpty()) {
                ChatMessage(
                    sender = MessageSender.ASSISTANT,
                    text = "Hiện chưa có dữ liệu ngày giỗ nào trong sổ gia phả nội bộ. Ban trị sự có thể thêm mới qua mục Hồ sơ / Quản trị.",
                    payload = RichCardPayload.TextOnly,
                    toolUsed = "get_upcoming_memorials(days_ahead=$daysAhead)",
                    isSampleAiOutput = true
                )
            } else {
                val nearest = allYear.first()
                ChatMessage(
                    sender = MessageSender.ASSISTANT,
                    text = "Trong $daysAhead ngày tới chưa có ngày giỗ nào. Ngày giỗ gần nhất trong năm là của ${nearest.member.fullName} (${nearest.lunarDateText}, tức ${nearest.solarDateText} Dương lịch):",
                    speechText = "Trong $daysAhead ngày tới chưa có ngày giỗ. Ngày giỗ gần nhất là của ${nearest.member.fullName}, vào ${nearest.lunarDateText}, nhằm ngày ${nearest.solarDateText} dương lịch.",
                    payload = RichCardPayload.MemorialList(allYear.take(3)),
                    toolUsed = "get_upcoming_memorials(days_ahead=366)",
                    isSampleAiOutput = true
                )
            }
        }

        val first = upcoming.first()
        val speech = buildString {
            append("Có ${upcoming.size} ngày giỗ sắp tới trong $daysAhead ngày tới. ")
            append("Gần nhất là ngày giỗ ${first.member.fullName}, ${first.relationLabel}, ")
            append("nhằm ${first.lunarDateText}, tức ngày ${first.solarDateText} dương lịch, còn ${first.daysRemaining} ngày nữa.")
        }
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Tìm thấy ${upcoming.size} ngày giỗ sắp tới (đã tự động quy đổi từ Lịch Âm sang Lịch Dương năm nay):",
            speechText = speech,
            payload = RichCardPayload.MemorialList(upcoming),
            toolUsed = "get_upcoming_memorials(days_ahead=$daysAhead)",
            isSampleAiOutput = true
        )
    }

    private suspend fun handleGetTetPlan(): ChatMessage {
        val schedules = clanRepository.getTetSchedules()
        if (schedules.isEmpty()) {
            return ChatMessage(
                sender = MessageSender.ASSISTANT,
                text = "Hiện chưa có tuyến lịch chúc Tết nào được tạo trong chi họ. Bạn có thể gõ \"Tạo lịch chúc Tết sáng Mùng 1\" để lập tuyến mới.",
                payload = RichCardPayload.TextOnly,
                toolUsed = "create_or_get_tet_plan(action=GET)",
                isSampleAiOutput = true
            )
        }
        val primary = schedules.first()
        val speech = "Lịch chúc Tết gần nhất là ${primary.title}, khởi hành lúc ${primary.startTimeIso}, trưởng đoàn là ${primary.leaderName}, đi qua ${primary.stops.size} điểm đến."
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Dưới đây là tuyến lịch chúc Tết của chi họ. Bác và anh chị có thể bấm Tham gia, Bận hoặc Chia sẻ sang Zalo:",
            speechText = speech,
            payload = RichCardPayload.TetScheduleCard(primary),
            toolUsed = "create_or_get_tet_plan(action=GET)",
            isSampleAiOutput = true
        )
    }

    private suspend fun handleSearchMentors(raw: String, norm: String): ChatMessage {
        val topic = extractMentorTopic(raw, norm)
        val mentors = clanRepository.searchMentors(topic)
        if (mentors.isEmpty()) {
            return ChatMessage(
                sender = MessageSender.ASSISTANT,
                text = "Hiện chưa tìm thấy Mentor nào trong chi họ khớp với chủ đề \"$topic\". Bạn có thể gõ \"Tìm Mentor\" để xem tất cả các cô chú, anh chị sẵn sàng hỗ trợ.",
                payload = RichCardPayload.TextOnly,
                toolUsed = "search_mentors(topic_or_skill=\"$topic\")",
                isSampleAiOutput = true
            )
        }
        val names = mentors.take(3).joinToString(", ") { it.fullName }
        val topicLabel = if (topic.isBlank()) "Tất cả lĩnh vực" else topic
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Tìm thấy ${mentors.size} Mentor trong chi họ sẵn sàng tư vấn ($topicLabel):",
            speechText = "Tìm thấy ${mentors.size} người cố vấn trong chi họ, gồm $names. Bạn có thể bấm gọi điện hoặc nhắn Zalo ngay trên thẻ.",
            payload = RichCardPayload.MentorList(queryTopic = topicLabel, mentors = mentors),
            toolUsed = "search_mentors(topic_or_skill=\"$topicLabel\")",
            isSampleAiOutput = true
        )
    }

    private suspend fun handleViewSupportRequests(isAdminOrElder: Boolean): ChatMessage {
        val requests = clanRepository.getSupportRequests(isAdminOrElder)
        if (requests.isEmpty()) {
            return ChatMessage(
                sender = MessageSender.ASSISTANT,
                text = "Hiện chưa có yêu cầu nào trong Vòng tròn hỗ trợ mà tài khoản của bạn có quyền xem.",
                payload = RichCardPayload.TextOnly,
                toolUsed = "get_support_requests(is_elder=$isAdminOrElder)",
                isSampleAiOutput = true
            )
        }
        val scopeNote = if (isAdminOrElder) {
            "Hiển thị đầy đủ cả mục Toàn chi họ và mục riêng Chỉ Bô lão / Ban trị sự:"
        } else {
            "Hiển thị các yêu cầu thuộc phạm vi Toàn chi họ:"
        }
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Vòng tròn hỗ trợ chi họ Ngô có ${requests.size} mục. $scopeNote",
            speechText = "Vòng tròn hỗ trợ hiện có ${requests.size} yêu cầu. Gần nhất là: ${requests.first().title}.",
            payload = RichCardPayload.SupportList(requests),
            toolUsed = "get_support_requests",
            isSampleAiOutput = true
        )
    }

    private suspend fun handleSearchHistory(raw: String, norm: String): ChatMessage {
        val category = when {
            norm.contains("di tich") || norm.contains("den tho") || norm.contains("duong lam") -> KnowledgeCategory.DI_TICH
            norm.contains("danh nhan") || norm.contains("ngo si lien") -> KnowledgeCategory.DANH_NHAN
            norm.contains("dai pha") -> KnowledgeCategory.DAI_PHA
            norm.contains("thong bao") -> KnowledgeCategory.THONG_BAO
            else -> null
        }
        val matches = clanRepository.searchNgoTocHistory(raw, category)
        val picked = when {
            matches.isNotEmpty() && (norm.contains("nghe lich su ho ngo") || norm == "lich su") -> {
                val item = matches[historyRotationIndex % matches.size]
                historyRotationIndex++
                item
            }
            matches.isNotEmpty() -> matches.first()
            else -> null
        }

        if (picked == null) {
            return ChatMessage(
                sender = MessageSender.ASSISTANT,
                text = "Không tìm thấy bài viết công khai nào trên kho tri thức ngotoc.vn khớp với \"$raw\". Hệ thống không tự suy diễn thông tin lịch sử.",
                payload = RichCardPayload.TextOnly,
                toolUsed = "search_ngotoc_history(query=\"$raw\")",
                isSampleAiOutput = true
            )
        }

        val speech = "${picked.title}. ${picked.contentChunk}. Nguồn: Hội đồng Họ Ngô Việt Nam, ngotoc.vn."
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Trích xuất từ kho tri thức công khai Tầng 1 (ngotoc.vn). Mời bác/anh chị bấm \"Nghe kể chuyện\" hoặc mở bài gốc:",
            speechText = speech,
            payload = RichCardPayload.HistoryStory(
                knowledge = picked,
                sourceAttribution = RichCardPayload.MANDATORY_NGOTOC_ATTRIBUTION
            ),
            toolUsed = "search_ngotoc_history(category=${picked.category.name})",
            isSampleAiOutput = true
        )
    }

    private suspend fun handleFindMemberOrFallback(
        raw: String,
        norm: String,
        activeMember: Member?
    ): ChatMessage {
        val cleanedQuery = raw
            .replace(Regex("(?i)(tìm|tra cứu|cho hỏi|hỏi về|số điện thoại|sdt|vai vế|xưng hô|của|là ai|ở đâu)"), " ")
            .replace(Regex("[?.,!]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        val searchKey = if (cleanedQuery.length >= 2) cleanedQuery else raw
        val matches = clanRepository.findMemberAndRelation(searchKey, activeMember?.id)

        if (matches.isNotEmpty()) {
            val best = matches.first()
            val member = best.member
            val phoneNote = if (member.phone.isNotBlank()) "Số điện thoại ${member.phone}." else "Chưa lưu số điện thoại."
            val speech = "${member.fullName}, đời thứ ${member.generation}. Gợi ý xưng hô: ${best.suggestedAddressing}. $phoneNote"
            return ChatMessage(
                sender = MessageSender.ASSISTANT,
                text = "Đã tìm thấy thành viên khớp với \"$searchKey\" (tra cứu trên cả họ tên và biệt danh):",
                speechText = speech,
                payload = RichCardPayload.MemberProfile(best),
                toolUsed = "find_member_and_relation(query_name=\"$searchKey\")",
                isSampleAiOutput = true
            )
        }

        // Không tìm thấy -> tuyệt đối không bịa đặt!
        val helpMessage = buildString {
            append("Chưa tìm thấy thông tin khớp với \"$raw\" trong dữ liệu gia phả nội bộ (hệ thống không suy diễn tên, vai vế hay số điện thoại). ")
            append("Bạn có thể thử:\n")
            append("• Hỏi tên hoặc biệt danh: \"Chú Ba\", \"Ông Cuội\", \"Cô Út\", \"Cháu Lan\"\n")
            append("• Tra ngày giỗ: \"Giỗ sắp tới\" hoặc \"Giỗ cả năm\"\n")
            append("• Vòng tròn hỗ trợ: \"Xem vòng tròn hỗ trợ\" hoặc \"Tạo yêu cầu hỗ trợ…\"\n")
            append("• Kho lịch sử ngotoc.vn: \"Ngô Quyền\", \"Đường Lâm\", \"Ngô Sĩ Liên\"")
        }
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = helpMessage,
            speechText = "Chưa tìm thấy thông tin khớp với yêu cầu trong sổ gia phả. Bạn có thể hỏi tên hoặc biệt danh như Chú Ba, Ông Cuội, hoặc bấm các nút gợi ý nhanh.",
            payload = RichCardPayload.TextOnly,
            toolUsed = "find_member_and_relation(query_name=\"$searchKey\")",
            isSampleAiOutput = true
        )
    }

    private fun handleDraftSupportRequest(
        raw: String,
        norm: String,
        activeMember: Member?
    ): ChatMessage {
        val isEldersOnly = norm.contains("bo lao") || norm.contains("ban tri su") || norm.contains("noi bo")
        val visibility = if (isEldersOnly) SupportVisibility.CORE_ELDERS_ONLY else SupportVisibility.ALL_CLAN

        val extractedBody = raw
            .replace(Regex("(?i)(tạo yêu cầu hỗ trợ|tạo hỗ trợ|đăng hỗ trợ|cần hỗ trợ|chỉ bô lão|ban trị sự)"), "")
            .trim()
            .trimStart(':', '-', ' ')

        val title = if (extractedBody.length >= 6) {
            extractedBody.take(72)
        } else {
            "Đề xuất hỗ trợ kết nối việc làm / học tập cho con cháu chi họ"
        }
        val description = if (extractedBody.length >= 6) {
            extractedBody
        } else {
            "Nhờ các cô chú và anh chị trong chi họ Ngô hỗ trợ kết nối thông tin. Chi tiết sẽ trao đổi trực tiếp qua điện thoại hoặc nhóm Zalo chi họ."
        }

        val action = PendingWriteAction.CreateSupportRequest(
            title = title,
            description = description,
            visibility = visibility,
            createdBy = activeMember?.id ?: "m_anh_minh",
            createdByName = activeMember?.fullName ?: "Ngô Đức Minh"
        )
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Tôi đã trích xuất bản nháp yêu cầu Vòng tròn hỗ trợ. Vui lòng kiểm tra kỹ và bấm \"Xác nhận lưu\" để đăng:",
            speechText = "Đã soạn bản nháp yêu cầu hỗ trợ: $title. Vui lòng bấm Xác nhận lưu để ghi vào sổ chi họ.",
            payload = RichCardPayload.ConfirmWrite(action = action, state = ConfirmWriteState.PENDING),
            toolUsed = "create_support_request (chờ xác nhận)",
            isSampleAiOutput = true
        )
    }

    private fun handleDraftTetSchedule(raw: String, activeMember: Member?): ChatMessage {
        val cleaned = raw
            .replace(Regex("(?i)(tạo lịch chúc tết|tạo tuyến chúc tết|thêm lịch chúc tết|tạo lịch tết)"), "")
            .trim()
            .trimStart(':', '-', ' ')
        val title = if (cleaned.length >= 5) cleaned.take(70) else "Tuyến chúc Tết chiều Mùng 1 (Nhánh Hà Nội)"
        val action = PendingWriteAction.CreateTetSchedule(
            title = title,
            startTimeIso = "14:30 • Chiều Mùng 1 Tết (06/02/2027)",
            stops = listOf("Nhà Cô Út (Cầu Giấy)", "Nhà Anh Minh (Thanh Xuân)", "Gặp mặt đầu xuân"),
            leaderName = activeMember?.fullName ?: "Ngô Đức Minh"
        )
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Đã lập bản nháp tuyến lịch chúc Tết mới. Vui lòng bấm \"Xác nhận lưu\" để lưu vào lịch chi họ:",
            speechText = "Đã soạn bản nháp lịch chúc Tết: $title. Vui lòng kiểm tra và bấm Xác nhận lưu.",
            payload = RichCardPayload.ConfirmWrite(action = action, state = ConfirmWriteState.PENDING),
            toolUsed = "create_or_get_tet_plan(action=CREATE, chờ xác nhận)",
            isSampleAiOutput = true
        )
    }

    private fun handleDraftUpsertMember(raw: String, activeMember: Member?): ChatMessage {
        val cleaned = raw
            .replace(Regex("(?i)(thêm thành viên|cập nhật thành viên|thêm con cháu|ghi gia phả)"), "")
            .trim()
            .trimStart(':', '-', ' ')
        val phoneMatch = Regex("0\\d{8,10}").find(cleaned)?.value.orEmpty()
        val guessedName = cleaned
            .replace(phoneMatch, "")
            .split(",", "-", "sdt", "SĐT", "đời")
            .firstOrNull()
            ?.trim()
            ?.takeIf { it.length >= 3 }
            ?: "Ngô Gia Huy"

        val nextGen = ((activeMember?.generation ?: 4) + 1).coerceIn(1, 10)
        val action = PendingWriteAction.UpsertMember(
            fullName = guessedName,
            aliases = listOf("Cháu ${guessedName.substringAfterLast(" ")}"),
            generation = nextGen,
            phone = phoneMatch,
            location = activeMember?.location ?: "Hà Nội",
            occupation = "Thành viên chi họ Ngô",
            isDeceased = false,
            memorialInfo = null
        )
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "AI đã trích xuất thông tin thành viên cần lưu vào gia phả. Để bảo đảm độ chính xác, vui lòng kiểm tra và bấm \"Xác nhận lưu\":",
            speechText = "Đã trích xuất thông tin thành viên $guessedName, đời thứ $nextGen. Vui lòng bấm Xác nhận lưu để ghi vào sổ gia phả.",
            payload = RichCardPayload.ConfirmWrite(action = action, state = ConfirmWriteState.PENDING),
            toolUsed = "upsert_member (Human-in-the-Loop)",
            isSampleAiOutput = true
        )
    }

    private fun extractMentorTopic(raw: String, norm: String): String {
        return when {
            norm.contains("xay dung") || norm.contains("dat dai") -> "Xây dựng"
            norm.contains("ke toan") || norm.contains("thue") || norm.contains("tai chinh") -> "Kế toán"
            norm.contains("y te") || norm.contains("bac si") || norm.contains("suc khoe") -> "Y tế"
            norm.contains("cong nghe") || norm.contains("lap trinh") || norm.contains("it") -> "Công nghệ thông tin"
            norm.contains("nong nghiep") || norm.contains("gia pha") -> "Nông nghiệp"
            else -> ""
        }
    }
}
