package com.example.data.repository

import com.example.data.local.ClanSeedData
import com.example.data.local.NgoTocDao
import com.example.data.local.toDomain
import com.example.data.local.toEntity
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.Member
import com.example.domain.model.MemberWithRelation
import com.example.domain.model.NgoTocKnowledge
import com.example.domain.model.Relationship
import com.example.domain.model.RsvpStatus
import com.example.domain.model.SupportRequest
import com.example.domain.model.SupportStatus
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetParticipant
import com.example.domain.model.TetSchedule
import com.example.domain.model.UpcomingMemorial
import com.example.domain.util.KinshipResolver
import com.example.domain.util.VietnameseLunarCalendar
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.util.UUID

/**
 * Kho dữ liệu 2 tầng:
 * - Tầng 1 (Public RAG): Chỉ đọc từ bảng ngotoc_knowledge (tách biệt hoàn toàn khỏi Tầng 2).
 * - Tầng 2 (Private DB): Quản lý thành viên, quan hệ gia phả, lịch chúc Tết và Vòng tròn hỗ trợ.
 */
interface ClanRepository {
    val membersFlow: Flow<List<Member>>
    val relationshipsFlow: Flow<List<Relationship>>
    val tetSchedulesFlow: Flow<List<TetSchedule>>
    val supportRequestsFlow: Flow<List<SupportRequest>>
    val knowledgeFlow: Flow<List<NgoTocKnowledge>>

    suspend fun ensureSeeded()

    // 6 Core Tool Operations (chống bịa đặt: luôn truy vấn DB thật)
    suspend fun getUpcomingMemorials(daysAhead: Int, requesterId: String?): List<UpcomingMemorial>
    suspend fun findMemberAndRelation(queryName: String, requesterId: String?): List<MemberWithRelation>
    suspend fun getTetSchedules(): List<TetSchedule>
    suspend fun createTetSchedule(title: String, startTimeIso: String, stops: List<String>, leaderName: String): TetSchedule
    suspend fun updateTetRsvp(scheduleId: String, memberId: String, memberName: String, status: RsvpStatus): TetSchedule?
    suspend fun searchMentors(topicOrSkill: String): List<Member>
    suspend fun getSupportRequests(isAdminOrElder: Boolean): List<SupportRequest>
    suspend fun createSupportRequest(
        title: String,
        description: String,
        visibility: SupportVisibility,
        createdBy: String,
        createdByName: String
    ): SupportRequest
    suspend fun toggleSupportRequestResolved(requestId: String): SupportRequest?
    suspend fun upsertMember(member: Member): Member
    suspend fun upsertRelationship(relationship: Relationship): Relationship
    suspend fun searchNgoTocHistory(query: String, category: KnowledgeCategory? = null): List<NgoTocKnowledge>
}

class LocalRoomClanRepository(
    private val dao: NgoTocDao
) : ClanRepository {

    override val membersFlow: Flow<List<Member>> =
        dao.observeMembers().map { list -> list.map { it.toDomain() } }

    override val relationshipsFlow: Flow<List<Relationship>> =
        dao.observeRelationships().map { list -> list.map { it.toDomain() } }

    override val tetSchedulesFlow: Flow<List<TetSchedule>> =
        dao.observeTetSchedules().map { list -> list.map { it.toDomain() } }

    override val supportRequestsFlow: Flow<List<SupportRequest>> =
        dao.observeSupportRequests().map { list -> list.map { it.toDomain() } }

    override val knowledgeFlow: Flow<List<NgoTocKnowledge>> =
        dao.observeKnowledge().map { list -> list.map { it.toDomain() } }

    override suspend fun ensureSeeded() {
        if (dao.countMembers() == 0) {
            dao.insertMembers(ClanSeedData.initialMembers().map { it.toEntity() })
            dao.insertRelationships(ClanSeedData.initialRelationships().map { it.toEntity() })
            dao.insertTetSchedules(ClanSeedData.initialTetSchedules().map { it.toEntity() })
            dao.insertSupportRequests(ClanSeedData.initialSupportRequests().map { it.toEntity() })
        }
        if (dao.countKnowledge() == 0) {
            dao.insertKnowledge(ClanSeedData.initialNgoTocKnowledge().map { it.toEntity() })
        }
    }

    override suspend fun getUpcomingMemorials(
        daysAhead: Int,
        requesterId: String?
    ): List<UpcomingMemorial> {
        ensureSeeded()
        val allMembers = dao.getAllMembersOnce().map { it.toDomain() }
        val relationships = dao.getAllRelationshipsOnce().map { it.toDomain() }
        val requester = allMembers.firstOrNull { it.id == requesterId }
        val today = VietnameseLunarCalendar.todaySolarVietnam()

        return allMembers
            .filter { it.isDeceased && it.memorialInfo != null }
            .map { member ->
                val info = requireNotNull(member.memorialInfo)
                val occurrence = VietnameseLunarCalendar.nextMemorialOccurrence(
                    lunarDay = info.lunarDay,
                    lunarMonth = info.lunarMonth,
                    isLeapMonth = info.isLeapMonth,
                    fromDate = today
                )
                val leapSuffix = if (info.isLeapMonth) " (nhuận)" else ""
                val lunarText = "${info.lunarDay}/${info.lunarMonth}$leapSuffix Âm lịch"
                val relation = KinshipResolver.resolveRelation(
                    requester = requester,
                    target = member,
                    allMembers = allMembers,
                    relationships = relationships
                )
                UpcomingMemorial(
                    member = member,
                    relationLabel = relation.suggestedAddressing,
                    lunarDateText = lunarText,
                    solarDateText = occurrence.solarDate.formatVietnamese(),
                    daysRemaining = occurrence.daysRemaining
                )
            }
            .filter { it.daysRemaining <= daysAhead }
            .sortedBy { it.daysRemaining }
    }

    override suspend fun findMemberAndRelation(
        queryName: String,
        requesterId: String?
    ): List<MemberWithRelation> {
        ensureSeeded()
        val allMembers = dao.getAllMembersOnce().map { it.toDomain() }
        val relationships = dao.getAllRelationshipsOnce().map { it.toDomain() }
        val requester = allMembers.firstOrNull { it.id == requesterId }
        val matches = KinshipResolver.findMatchingMembers(queryName, allMembers)
        return matches.map { target ->
            KinshipResolver.resolveRelation(
                requester = requester,
                target = target,
                allMembers = allMembers,
                relationships = relationships
            )
        }
    }

    override suspend fun getTetSchedules(): List<TetSchedule> {
        ensureSeeded()
        return dao.getAllTetSchedulesOnce().map { it.toDomain() }
    }

    override suspend fun createTetSchedule(
        title: String,
        startTimeIso: String,
        stops: List<String>,
        leaderName: String
    ): TetSchedule {
        ensureSeeded()
        val newSchedule = TetSchedule(
            id = "tet_${UUID.randomUUID().toString().take(8)}",
            title = title,
            startTimeIso = startTimeIso,
            stops = stops,
            leaderName = leaderName,
            participants = emptyList()
        )
        dao.upsertTetSchedule(newSchedule.toEntity())
        return newSchedule
    }

    override suspend fun updateTetRsvp(
        scheduleId: String,
        memberId: String,
        memberName: String,
        status: RsvpStatus
    ): TetSchedule? {
        val current = dao.getTetScheduleById(scheduleId)?.toDomain() ?: return null
        val updatedParticipants = current.participants
            .filterNot { it.memberId == memberId } + TetParticipant(
            memberId = memberId,
            memberName = memberName,
            status = status
        )
        val updated = current.copy(participants = updatedParticipants)
        dao.upsertTetSchedule(updated.toEntity())
        return updated
    }

    override suspend fun searchMentors(topicOrSkill: String): List<Member> {
        ensureSeeded()
        val mentors = dao.getAllMembersOnce()
            .map { it.toDomain() }
            .filter { !it.isDeceased && it.isMentorAvailable }

        val normQuery = KinshipResolver.normalizeVietnamese(topicOrSkill)
        if (normQuery.isBlank() || normQuery in setOf("tat ca", "all", "mentor", "tim mentor")) {
            return mentors
        }
        val tokens = normQuery.split(" ").filter { it.length >= 2 }
        return mentors.filter { mentor ->
            val searchable = KinshipResolver.normalizeVietnamese(
                listOf(mentor.fullName, mentor.occupation, mentor.location)
                    .plus(mentor.mentorTags)
                    .plus(mentor.aliases)
                    .joinToString(" ")
            )
            searchable.contains(normQuery) || tokens.any { searchable.contains(it) }
        }
    }

    override suspend fun getSupportRequests(isAdminOrElder: Boolean): List<SupportRequest> {
        ensureSeeded()
        val all = dao.getAllSupportRequestsOnce().map { it.toDomain() }
        return if (isAdminOrElder) {
            all
        } else {
            all.filter { it.visibility == SupportVisibility.ALL_CLAN }
        }
    }

    override suspend fun createSupportRequest(
        title: String,
        description: String,
        visibility: SupportVisibility,
        createdBy: String,
        createdByName: String
    ): SupportRequest {
        ensureSeeded()
        val request = SupportRequest(
            id = "sup_${UUID.randomUUID().toString().take(8)}",
            title = title,
            description = description,
            visibility = visibility,
            status = SupportStatus.OPEN,
            createdBy = createdBy,
            createdByName = createdByName,
            createdAtMillis = System.currentTimeMillis()
        )
        dao.upsertSupportRequest(request.toEntity())
        return request
    }

    override suspend fun toggleSupportRequestResolved(requestId: String): SupportRequest? {
        val current = dao.getAllSupportRequestsOnce().firstOrNull { it.id == requestId }?.toDomain()
            ?: return null
        val nextStatus = if (current.status == SupportStatus.OPEN) {
            SupportStatus.RESOLVED
        } else {
            SupportStatus.OPEN
        }
        val updated = current.copy(status = nextStatus)
        dao.upsertSupportRequest(updated.toEntity())
        return updated
    }

    override suspend fun upsertMember(member: Member): Member {
        ensureSeeded()
        dao.upsertMember(member.toEntity())
        return member
    }

    override suspend fun upsertRelationship(relationship: Relationship): Relationship {
        ensureSeeded()
        dao.upsertRelationship(relationship.toEntity())
        return relationship
    }

    /**
     * Tầng 1 (Public RAG) — Truy vấn tách biệt hoàn toàn khỏi Tầng 2.
     * Sẵn sàng hoán đổi sang Vector/Internal RAG khi người dùng kết nối kho RAG nội bộ.
     */
    override suspend fun searchNgoTocHistory(
        query: String,
        category: KnowledgeCategory?
    ): List<NgoTocKnowledge> {
        ensureSeeded()
        val allItems = dao.getAllKnowledgeOnce().map { it.toDomain() }
        val filteredByCat = if (category != null) {
            allItems.filter { it.category == category }
        } else {
            allItems
        }
        val normQuery = KinshipResolver.normalizeVietnamese(query)
        if (normQuery.isBlank() || normQuery.contains("nghe lich su ho ngo") || normQuery == "lich su") {
            return filteredByCat
        }

        val tokens = normQuery.split(" ").filter { it.length >= 2 }
        val scored = filteredByCat.mapNotNull { item ->
            val corpus = KinshipResolver.normalizeVietnamese(
                "${item.title} ${item.contentChunk} ${item.keywords.joinToString(" ")} ${item.category.displayLabel}"
            )
            var score = 0
            if (corpus.contains(normQuery)) score += 60
            for (token in tokens) {
                if (corpus.contains(token)) score += 15
            }
            if (score > 0) item to score else null
        }.sortedByDescending { it.second }.map { it.first }

        return scored
    }
}
