package com.example.domain.model

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * 3.1. Bảng members — Thành viên & Người đã khuất (Tầng 2: Private DB)
 * Luôn tách riêng lunarDay, lunarMonth, isLeapMonth trong MemorialInfo, không lưu cứng ngày Dương.
 */
@JsonClass(generateAdapter = true)
data class MemorialInfo(
    @Json(name = "lunar_day") val lunarDay: Int,
    @Json(name = "lunar_month") val lunarMonth: Int,
    @Json(name = "is_leap_month") val isLeapMonth: Boolean = false,
    @Json(name = "grave_lat") val graveLat: Double? = null,
    @Json(name = "grave_lng") val graveLng: Double? = null,
    @Json(name = "biography") val biography: String = ""
)

/**
 * Phân nhánh cá nhân hóa: Bên Nội, Bên Ngoại, Dâu rể / Thông gia
 */
enum class LineageSide(val displayLabel: String, val shortLabel: String) {
    PATERNAL("Bên Nội", "Nội"),
    MATERNAL("Bên Ngoại", "Ngoại"),
    IN_LAW("Dâu rể / Thông gia", "Thông gia")
}

/**
 * Hai phiên bản giao diện: Người Cao Tuổi (mặc định, 1 cột, chữ to) và Đầy đủ.
 */
enum class AppUiMode(val displayLabel: String) {
    SENIOR("Phiên bản Người Cao Tuổi"),
    STANDARD("Phiên bản Đầy đủ")
}

@JsonClass(generateAdapter = true)
data class Member(
    @Json(name = "id") val id: String,
    @Json(name = "full_name") val fullName: String,
    @Json(name = "aliases") val aliases: List<String> = emptyList(),
    @Json(name = "generation") val generation: Int,
    @Json(name = "is_deceased") val isDeceased: Boolean = false,
    @Json(name = "avatar_url") val avatarUrl: String = "",
    @Json(name = "phone") val phone: String = "",
    @Json(name = "zalo_link") val zaloLink: String = "",
    @Json(name = "facebook_url") val facebookUrl: String = "",
    @Json(name = "messenger_url") val messengerUrl: String = "",
    @Json(name = "lineage_side") val lineageSide: LineageSide = LineageSide.PATERNAL,
    @Json(name = "location") val location: String = "",
    @Json(name = "occupation") val occupation: String = "",
    @Json(name = "mentor_tags") val mentorTags: List<String> = emptyList(),
    @Json(name = "is_mentor_available") val isMentorAvailable: Boolean = false,
    @Json(name = "memorial_info") val memorialInfo: MemorialInfo? = null
)

/**
 * 3.2. Bảng relationships — Quan hệ gia phả (Tầng 2: Private DB)
 */
enum class RelationType {
    FATHER,
    MOTHER,
    SPOUSE,
    CHILD
}

@JsonClass(generateAdapter = true)
data class Relationship(
    @Json(name = "id") val id: String,
    @Json(name = "from_member_id") val fromMemberId: String,
    @Json(name = "to_member_id") val toMemberId: String,
    @Json(name = "relation_type") val relationType: RelationType
)

/**
 * 3.3. Bảng tet_schedules — Lịch trình đi chúc Tết (Tầng 2: Private DB)
 */
enum class RsvpStatus {
    JOINED,
    DECLINED
}

@JsonClass(generateAdapter = true)
data class TetParticipant(
    @Json(name = "member_id") val memberId: String,
    @Json(name = "member_name") val memberName: String = "",
    @Json(name = "status") val status: RsvpStatus
)

@JsonClass(generateAdapter = true)
data class TetSchedule(
    @Json(name = "id") val id: String,
    @Json(name = "title") val title: String,
    @Json(name = "start_time") val startTimeIso: String,
    @Json(name = "stops") val stops: List<String>,
    @Json(name = "leader_name") val leaderName: String,
    @Json(name = "participants") val participants: List<TetParticipant> = emptyList()
)

/**
 * 3.4. Bảng support_requests — Vòng tròn hỗ trợ (Tầng 2: Private DB)
 */
enum class SupportVisibility(val displayLabel: String) {
    ALL_CLAN("Toàn chi họ"),
    CORE_ELDERS_ONLY("Chỉ Bô lão / Ban trị sự")
}

enum class SupportStatus(val displayLabel: String) {
    OPEN("Đang cần hỗ trợ"),
    RESOLVED("Đã hoàn thành")
}

@JsonClass(generateAdapter = true)
data class SupportRequest(
    @Json(name = "id") val id: String,
    @Json(name = "title") val title: String,
    @Json(name = "description") val description: String,
    @Json(name = "visibility") val visibility: SupportVisibility,
    @Json(name = "status") val status: SupportStatus = SupportStatus.OPEN,
    @Json(name = "created_by") val createdBy: String,
    @Json(name = "created_by_name") val createdByName: String = "",
    @Json(name = "created_at") val createdAtMillis: Long = System.currentTimeMillis()
)

/**
 * 3.5. Bảng ngotoc_knowledge — Tầng Đại tộc (Public RAG từ https://ngotoc.vn/)
 * Tách biệt hoàn toàn khỏi Tầng 2 (Private DB).
 */
enum class KnowledgeCategory(val displayLabel: String) {
    LICH_SU("Lịch sử"),
    DAI_PHA("Đại phả"),
    DANH_NHAN("Danh nhân"),
    DI_TICH("Di tích thờ tự"),
    THONG_BAO("Thông báo")
}

@JsonClass(generateAdapter = true)
data class NgoTocKnowledge(
    @Json(name = "id") val id: String,
    @Json(name = "category") val category: KnowledgeCategory,
    @Json(name = "title") val title: String,
    @Json(name = "content_chunk") val contentChunk: String,
    @Json(name = "source_url") val sourceUrl: String,
    @Json(name = "keywords") val keywords: List<String> = emptyList()
)

/**
 * Các kiểu dữ liệu tổng hợp trả ra từ Tool Execution
 */
data class UpcomingMemorial(
    val member: Member,
    val relationLabel: String,
    val lunarDateText: String,
    val solarDateText: String,
    val daysRemaining: Int
)

data class MemberWithRelation(
    val member: Member,
    val suggestedAddressing: String,
    val relationSummary: String
)
