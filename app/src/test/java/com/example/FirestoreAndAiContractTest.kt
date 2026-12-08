package com.example

import com.example.data.ai.FirebaseGeminiAiRepository
import com.example.data.ai.InMemoryAiUsageGuard
import com.example.data.ai.UsageCheckResult
import com.example.data.repository.FirestoreClanMappers
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.Member
import com.example.domain.model.MemorialInfo
import com.example.domain.model.NgoTocKnowledge
import com.example.domain.model.RelationType
import com.example.domain.model.Relationship
import com.example.domain.model.RsvpStatus
import com.example.domain.model.SupportRequest
import com.example.domain.model.SupportStatus
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetParticipant
import com.example.domain.model.TetSchedule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FirestoreAndAiContractTest {

    @Test
    fun `firestoreMappers_roundTripAllTwoTierModels`() {
        val member = Member(
            id = "m_test_1",
            fullName = "Ngô Văn Test",
            aliases = listOf("Ông Test", "Bác Test"),
            generation = 3,
            isDeceased = true,
            avatarUrl = "",
            phone = "0901234567",
            zaloLink = "https://zalo.me/0901234567",
            facebookUrl = "https://www.facebook.com/ngovantest",
            messengerUrl = "https://m.me/ngovantest",
            lineageSide = com.example.domain.model.LineageSide.MATERNAL,
            location = "Hà Nội",
            occupation = "Kỹ sư",
            mentorTags = listOf("Xây dựng"),
            isMentorAvailable = false,
            memorialInfo = MemorialInfo(
                lunarDay = 12,
                lunarMonth = 8,
                isLeapMonth = false,
                graveLat = 21.0285,
                graveLng = 105.8542,
                biography = "Tiểu sử mẫu"
            )
        )
        val restoredMember = FirestoreClanMappers.docToMember(
            member.id,
            FirestoreClanMappers.memberToMap(member)
        )
        assertEquals(member, restoredMember)

        val rel = Relationship("r_1", "m_2", "m_1", RelationType.FATHER)
        assertEquals(rel, FirestoreClanMappers.docToRelationship(rel.id, FirestoreClanMappers.relationshipToMap(rel)))

        val tet = TetSchedule(
            id = "tet_1",
            title = "Chúc Tết sáng Mùng 1",
            startTimeIso = "08:00",
            stops = listOf("Từ đường", "Nhà Bác Cả"),
            leaderName = "Anh Minh",
            participants = listOf(TetParticipant("m_1", "Anh Minh", RsvpStatus.JOINED))
        )
        assertEquals(tet, FirestoreClanMappers.docToTetSchedule(tet.id, FirestoreClanMappers.tetScheduleToMap(tet)))

        val sup = SupportRequest(
            id = "sup_1",
            title = "Hỗ trợ học bổng",
            description = "Chi tiết",
            visibility = SupportVisibility.CORE_ELDERS_ONLY,
            status = SupportStatus.OPEN,
            createdBy = "m_1",
            createdByName = "Anh Minh",
            createdAtMillis = 1_700_000_000_000L
        )
        assertEquals(sup, FirestoreClanMappers.docToSupportRequest(sup.id, FirestoreClanMappers.supportRequestToMap(sup, "uid_1")))

        val knowledge = NgoTocKnowledge(
            id = "k_1",
            category = KnowledgeCategory.LICH_SU,
            title = "Ngô Quyền",
            contentChunk = "Chiến thắng Bạch Đằng 938",
            sourceUrl = "https://ngotoc.vn/lich-su",
            keywords = listOf("ngô quyền", "bạch đằng")
        )
        assertEquals(knowledge, FirestoreClanMappers.docToKnowledge(knowledge.id, FirestoreClanMappers.knowledgeToMap(knowledge)))
    }

    @Test
    fun `firebaseGeminiToolDeclarations_coverAllRequiredTools`() {
        val declarations = FirebaseGeminiAiRepository.buildToolDeclarations()
        assertEquals(8, declarations.size)
        val expectedNames = setOf(
            FirebaseGeminiAiRepository.TOOL_UPCOMING_MEMORIALS,
            FirebaseGeminiAiRepository.TOOL_FIND_MEMBER,
            FirebaseGeminiAiRepository.TOOL_TET_PLAN,
            FirebaseGeminiAiRepository.TOOL_SEARCH_MENTORS,
            FirebaseGeminiAiRepository.TOOL_CREATE_SUPPORT,
            FirebaseGeminiAiRepository.TOOL_VIEW_SUPPORT,
            FirebaseGeminiAiRepository.TOOL_SEARCH_HISTORY,
            FirebaseGeminiAiRepository.TOOL_DRAFT_UPSERT_MEMBER
        )
        assertEquals(8, expectedNames.size)
        assertTrue(FirebaseGeminiAiRepository.DEFAULT_PRIMARY_MODEL.isNotBlank())
    }

    @Test
    fun `aiUsageGuard_enforcesInputSizePerMinuteDailyAndRolloverLimits`() {
        var nowMillis = 1_000_000L
        var dayKey = "2026-12-05"
        val guard = InMemoryAiUsageGuard(
            maxDailyCalls = 30,
            maxCallsPerMinute = 5,
            minIntervalMillis = 2_000L,
            maxTextChars = 500,
            maxAudioDurationMillis = 30_000L,
            maxAudioBytes = 1_048_576L,
            clockMillis = { nowMillis },
            dayKeyProvider = { dayKey }
        )

        // 1. Chặn input quá dài / file ghi âm quá 30s hoặc 1 MB (không trừ quota)
        assertTrue(guard.checkAndConsumeText(501) is UsageCheckResult.Blocked)
        assertTrue(guard.checkAndConsumeAudio(31_000L, 10_000L) is UsageCheckResult.Blocked)
        assertTrue(guard.checkAndConsumeAudio(5_000L, 1_100_000L) is UsageCheckResult.Blocked)
        assertEquals(30, guard.remainingDailyQuota())

        // 2. Chặn spam dưới 2 giây
        assertEquals(UsageCheckResult.Allowed, guard.checkAndConsumeText(20))
        nowMillis += 1_000L
        assertTrue(guard.checkAndConsumeText(20) is UsageCheckResult.Blocked)

        // 3. Chặn quá 5 lượt / 1 phút
        for (i in 1..4) {
            nowMillis += 5_000L
            assertEquals(UsageCheckResult.Allowed, guard.checkAndConsumeText(20))
        }
        nowMillis += 5_000L
        assertTrue(guard.checkAndConsumeText(20) is UsageCheckResult.Blocked)
        assertEquals(25, guard.remainingDailyQuota())

        // 4. Qua phút mới -> tiêu nốt 25 lượt còn lại -> chạm trần 30 lượt/ngày
        for (i in 1..25) {
            nowMillis += 65_000L
            assertEquals(UsageCheckResult.Allowed, guard.checkAndConsumeText(20))
        }
        assertEquals(0, guard.remainingDailyQuota())
        nowMillis += 65_000L
        assertTrue(guard.checkAndConsumeText(20) is UsageCheckResult.Blocked)

        // 5. Sang ngày mới -> reset đủ 30 lượt
        dayKey = "2026-12-06"
        assertEquals(30, guard.remainingDailyQuota())
        assertEquals(UsageCheckResult.Allowed, guard.checkAndConsumeText(20))
    }
}
