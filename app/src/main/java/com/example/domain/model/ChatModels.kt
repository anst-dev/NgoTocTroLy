package com.example.domain.model

import java.util.UUID

/**
 * 8 loại giao diện động (Generative UI) do AI Agent trả về.
 */
enum class UiType {
    TEXT,
    MEMORIAL_CARD,
    MEMBER_CARD,
    TET_RSVP_CARD,
    MENTOR_LIST_CARD,
    SUPPORT_CARD,
    HISTORY_STORY_CARD,
    CONFIRM_WRITE_CARD
}

enum class MessageSender {
    USER,
    ASSISTANT
}

enum class ConfirmWriteState {
    PENDING,
    CONFIRMED,
    CANCELLED
}

/**
 * Các hành động ghi dữ liệu cần xác nhận từ người dùng (Human-in-the-Loop).
 */
sealed interface PendingWriteAction {
    val actionTitle: String
    val summaryFields: List<Pair<String, String>>

    data class CreateSupportRequest(
        val title: String,
        val description: String,
        val visibility: SupportVisibility,
        val createdBy: String,
        val createdByName: String
    ) : PendingWriteAction {
        override val actionTitle: String = "Tạo yêu cầu Vòng tròn hỗ trợ"
        override val summaryFields: List<Pair<String, String>> = listOf(
            "Tiêu đề" to title,
            "Nội dung" to description,
            "Phạm vi hiển thị" to visibility.displayLabel,
            "Người đề xuất" to createdByName
        )
    }

    data class CreateTetSchedule(
        val title: String,
        val startTimeIso: String,
        val stops: List<String>,
        val leaderName: String
    ) : PendingWriteAction {
        override val actionTitle: String = "Tạo tuyến lịch chúc Tết mới"
        override val summaryFields: List<Pair<String, String>> = listOf(
            "Tuyến chúc Tết" to title,
            "Thời gian dự kiến" to startTimeIso,
            "Các điểm đến" to stops.joinToString(" → "),
            "Trưởng đoàn" to leaderName
        )
    }

    data class UpsertMember(
        val existingMemberId: String? = null,
        val fullName: String,
        val aliases: List<String>,
        val generation: Int,
        val phone: String,
        val location: String,
        val occupation: String,
        val isDeceased: Boolean = false,
        val memorialInfo: MemorialInfo? = null
    ) : PendingWriteAction {
        override val actionTitle: String =
            if (existingMemberId == null) "Thêm thành viên mới vào gia phả" else "Cập nhật thông tin thành viên"
        override val summaryFields: List<Pair<String, String>> = buildList {
            add("Họ và tên" to fullName)
            if (aliases.isNotEmpty()) add("Tên thường gọi / Biệt danh" to aliases.joinToString(", "))
            add("Đời thứ" to "Đời $generation")
            if (phone.isNotBlank()) add("Số điện thoại" to phone)
            if (location.isNotBlank()) add("Nơi sinh sống" to location)
            if (occupation.isNotBlank()) add("Nghề nghiệp" to occupation)
            if (isDeceased && memorialInfo != null) {
                val leap = if (memorialInfo.isLeapMonth) " (Nhuận)" else ""
                add("Ngày giỗ Âm lịch" to "${memorialInfo.lunarDay}/${memorialInfo.lunarMonth}$leap ÂL")
            }
        }
    }
}

/**
 * Payload động tương ứng với từng ui_type.
 */
sealed interface RichCardPayload {
    val uiType: UiType

    data object TextOnly : RichCardPayload {
        override val uiType: UiType = UiType.TEXT
    }

    data class MemorialList(
        val memorials: List<UpcomingMemorial>
    ) : RichCardPayload {
        override val uiType: UiType = UiType.MEMORIAL_CARD
    }

    data class MemberProfile(
        val memberWithRelation: MemberWithRelation
    ) : RichCardPayload {
        override val uiType: UiType = UiType.MEMBER_CARD
    }

    data class TetScheduleCard(
        val schedule: TetSchedule
    ) : RichCardPayload {
        override val uiType: UiType = UiType.TET_RSVP_CARD
    }

    data class MentorList(
        val queryTopic: String,
        val mentors: List<Member>
    ) : RichCardPayload {
        override val uiType: UiType = UiType.MENTOR_LIST_CARD
    }

    data class SupportList(
        val requests: List<SupportRequest>
    ) : RichCardPayload {
        override val uiType: UiType = UiType.SUPPORT_CARD
    }

    data class HistoryStory(
        val knowledge: NgoTocKnowledge,
        val sourceAttribution: String = MANDATORY_NGOTOC_ATTRIBUTION
    ) : RichCardPayload {
        override val uiType: UiType = UiType.HISTORY_STORY_CARD
    }

    data class ConfirmWrite(
        val action: PendingWriteAction,
        val state: ConfirmWriteState = ConfirmWriteState.PENDING,
        val resultNote: String? = null
    ) : RichCardPayload {
        override val uiType: UiType = UiType.CONFIRM_WRITE_CARD
    }

    companion object {
        const val MANDATORY_NGOTOC_ATTRIBUTION = "Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)"
    }
}

data class ChatMessage(
    val id: String = UUID.randomUUID().toString(),
    val sender: MessageSender,
    val text: String,
    val speechText: String = text,
    val payload: RichCardPayload = RichCardPayload.TextOnly,
    val toolUsed: String? = null,
    val isSampleAiOutput: Boolean = false,
    val timestampMillis: Long = System.currentTimeMillis()
)
