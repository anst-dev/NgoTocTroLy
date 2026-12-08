package com.example.data.repository

import com.example.data.local.ClanSeedData
import com.example.data.local.NgoTocDao
import com.example.data.local.toDomain
import com.example.data.local.toEntity
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.Member
import com.example.domain.model.MemberWithRelation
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
import com.example.domain.model.UpcomingMemorial
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.firestore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/**
 * Kho dữ liệu Offline-First đồng bộ 2 chiều với Cloud Firestore:
 * - Đọc tức thì từ Room SQLite cục bộ.
 * - Khi người dùng đã đăng nhập Firebase: đồng bộ real-time Tầng 1 (ngotoc_knowledge)
 *   và Tầng 2 (members, relationships, tet_schedules, support_requests) lên/xuống Firestore.
 */
class FirestoreSyncedClanRepository(
    private val dao: NgoTocDao,
    private val local: LocalRoomClanRepository = LocalRoomClanRepository(dao),
    private val firestoreProvider: () -> FirebaseFirestore? = {
        runCatching { Firebase.firestore }.getOrNull()
    },
    private val currentUidProvider: () -> String? = {
        runCatching { Firebase.auth.currentUser?.uid }.getOrNull()
    }
) : ClanRepository {

    private val syncScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val listeners = mutableListOf<ListenerRegistration>()
    private var lastSyncedUid: String? = null

    override val membersFlow: Flow<List<Member>> = local.membersFlow
    override val relationshipsFlow: Flow<List<Relationship>> = local.relationshipsFlow
    override val tetSchedulesFlow: Flow<List<TetSchedule>> = local.tetSchedulesFlow
    override val supportRequestsFlow: Flow<List<SupportRequest>> = local.supportRequestsFlow
    override val knowledgeFlow: Flow<List<NgoTocKnowledge>> = local.knowledgeFlow

    override suspend fun ensureSeeded() {
        local.ensureSeeded()
    }

    fun startCloudSync(isAdminElder: Boolean) {
        val uid = currentUidProvider() ?: return
        val db = firestoreProvider() ?: return
        if (lastSyncedUid == uid && listeners.isNotEmpty()) return

        stopCloudSync()
        lastSyncedUid = uid

        listeners += db.collection(COL_MEMBERS).addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener
            val remote = snap.documents.mapNotNull { FirestoreClanMappers.docToMember(it.id, it.data) }
            if (remote.isNotEmpty()) {
                syncScope.launch { dao.insertMembers(remote.map { it.toEntity() }) }
            }
        }

        listeners += db.collection(COL_RELATIONSHIPS).addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener
            val remote = snap.documents.mapNotNull { FirestoreClanMappers.docToRelationship(it.id, it.data) }
            if (remote.isNotEmpty()) {
                syncScope.launch { dao.insertRelationships(remote.map { it.toEntity() }) }
            }
        }

        listeners += db.collection(COL_TET_SCHEDULES).addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener
            val remote = snap.documents.mapNotNull { FirestoreClanMappers.docToTetSchedule(it.id, it.data) }
            if (remote.isNotEmpty()) {
                syncScope.launch { dao.insertTetSchedules(remote.map { it.toEntity() }) }
            }
        }

        val supportQuery = if (isAdminElder) {
            db.collection(COL_SUPPORT_REQUESTS)
        } else {
            db.collection(COL_SUPPORT_REQUESTS)
                .whereEqualTo("visibility", SupportVisibility.ALL_CLAN.name)
        }
        listeners += supportQuery.addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener
            val remote = snap.documents.mapNotNull { FirestoreClanMappers.docToSupportRequest(it.id, it.data) }
            if (remote.isNotEmpty()) {
                syncScope.launch { dao.insertSupportRequests(remote.map { it.toEntity() }) }
            }
        }

        listeners += db.collection(COL_KNOWLEDGE).addSnapshotListener { snap, err ->
            if (err != null || snap == null) return@addSnapshotListener
            val remote = snap.documents.mapNotNull { FirestoreClanMappers.docToKnowledge(it.id, it.data) }
            if (remote.isNotEmpty()) {
                syncScope.launch { dao.insertKnowledge(remote.map { it.toEntity() }) }
            }
        }
    }

    fun stopCloudSync() {
        listeners.forEach { runCatching { it.remove() } }
        listeners.clear()
        lastSyncedUid = null
    }

    /**
     * Đẩy dữ liệu khởi tạo lên Cloud nếu Firestore còn trống (chỉ đẩy nếu có quyền).
     */
    suspend fun seedCloudIfEmpty(isAdminElder: Boolean): Result<Int> = runCatching {
        val db = firestoreProvider() ?: throw IllegalStateException("Firestore chưa sẵn sàng.")
        val uid = currentUidProvider() ?: throw IllegalStateException("Cần đăng nhập trước khi đồng bộ lên Cloud.")
        ensureSeeded()

        var uploadedCount = 0
        val existingMembers = db.collection(COL_MEMBERS).limit(1).get().await()
        if (existingMembers.isEmpty) {
            val batch = db.batch()
            ClanSeedData.initialMembers().forEach { m ->
                batch.set(
                    db.collection(COL_MEMBERS).document(m.id),
                    FirestoreClanMappers.memberToMap(m),
                    SetOptions.merge()
                )
                uploadedCount++
            }
            ClanSeedData.initialRelationships().forEach { r ->
                batch.set(
                    db.collection(COL_RELATIONSHIPS).document(r.id),
                    FirestoreClanMappers.relationshipToMap(r),
                    SetOptions.merge()
                )
                uploadedCount++
            }
            ClanSeedData.initialTetSchedules().forEach { t ->
                batch.set(
                    db.collection(COL_TET_SCHEDULES).document(t.id),
                    FirestoreClanMappers.tetScheduleToMap(t),
                    SetOptions.merge()
                )
                uploadedCount++
            }
            ClanSeedData.initialSupportRequests()
                .filter { isAdminElder || it.visibility == SupportVisibility.ALL_CLAN }
                .forEach { s ->
                    batch.set(
                        db.collection(COL_SUPPORT_REQUESTS).document(s.id),
                        FirestoreClanMappers.supportRequestToMap(s, authorUid = uid),
                        SetOptions.merge()
                    )
                    uploadedCount++
                }
            if (isAdminElder) {
                ClanSeedData.initialNgoTocKnowledge().forEach { k ->
                    batch.set(
                        db.collection(COL_KNOWLEDGE).document(k.id),
                        FirestoreClanMappers.knowledgeToMap(k),
                        SetOptions.merge()
                    )
                    uploadedCount++
                }
            }
            batch.commit().await()
        }
        uploadedCount
    }

    override suspend fun getUpcomingMemorials(
        daysAhead: Int,
        requesterId: String?
    ): List<UpcomingMemorial> = local.getUpcomingMemorials(daysAhead, requesterId)

    override suspend fun findMemberAndRelation(
        queryName: String,
        requesterId: String?
    ): List<MemberWithRelation> = local.findMemberAndRelation(queryName, requesterId)

    override suspend fun getTetSchedules(): List<TetSchedule> = local.getTetSchedules()

    override suspend fun createTetSchedule(
        title: String,
        startTimeIso: String,
        stops: List<String>,
        leaderName: String
    ): TetSchedule {
        val created = local.createTetSchedule(title, startTimeIso, stops, leaderName)
        pushDocSafely(COL_TET_SCHEDULES, created.id, FirestoreClanMappers.tetScheduleToMap(created))
        return created
    }

    override suspend fun updateTetRsvp(
        scheduleId: String,
        memberId: String,
        memberName: String,
        status: RsvpStatus
    ): TetSchedule? {
        val updated = local.updateTetRsvp(scheduleId, memberId, memberName, status) ?: return null
        pushDocSafely(COL_TET_SCHEDULES, updated.id, FirestoreClanMappers.tetScheduleToMap(updated))
        return updated
    }

    override suspend fun searchMentors(topicOrSkill: String): List<Member> =
        local.searchMentors(topicOrSkill)

    override suspend fun getSupportRequests(isAdminOrElder: Boolean): List<SupportRequest> =
        local.getSupportRequests(isAdminOrElder)

    override suspend fun createSupportRequest(
        title: String,
        description: String,
        visibility: SupportVisibility,
        createdBy: String,
        createdByName: String
    ): SupportRequest {
        val created = local.createSupportRequest(title, description, visibility, createdBy, createdByName)
        val uid = currentUidProvider() ?: createdBy
        pushDocSafely(
            COL_SUPPORT_REQUESTS,
            created.id,
            FirestoreClanMappers.supportRequestToMap(created, authorUid = uid)
        )
        return created
    }

    override suspend fun toggleSupportRequestResolved(requestId: String): SupportRequest? {
        val updated = local.toggleSupportRequestResolved(requestId) ?: return null
        val db = firestoreProvider()
        if (db != null && currentUidProvider() != null) {
            syncScope.launch {
                runCatching {
                    db.collection(COL_SUPPORT_REQUESTS).document(updated.id)
                        .update("status", updated.status.name)
                        .await()
                }
            }
        }
        return updated
    }

    override suspend fun upsertMember(member: Member): Member {
        val saved = local.upsertMember(member)
        pushDocSafely(COL_MEMBERS, saved.id, FirestoreClanMappers.memberToMap(saved))
        return saved
    }

    override suspend fun upsertRelationship(relationship: Relationship): Relationship {
        val saved = local.upsertRelationship(relationship)
        pushDocSafely(COL_RELATIONSHIPS, saved.id, FirestoreClanMappers.relationshipToMap(saved))
        return saved
    }

    override suspend fun searchNgoTocHistory(
        query: String,
        category: KnowledgeCategory?
    ): List<NgoTocKnowledge> = local.searchNgoTocHistory(query, category)

    private fun pushDocSafely(collection: String, docId: String, payload: Map<String, Any?>) {
        val db = firestoreProvider() ?: return
        if (currentUidProvider() == null) return
        syncScope.launch {
            runCatching {
                db.collection(collection).document(docId)
                    .set(payload, SetOptions.merge())
                    .await()
            }
        }
    }

    companion object {
        const val COL_MEMBERS = "members"
        const val COL_RELATIONSHIPS = "relationships"
        const val COL_TET_SCHEDULES = "tet_schedules"
        const val COL_SUPPORT_REQUESTS = "support_requests"
        const val COL_KNOWLEDGE = "ngotoc_knowledge"
    }
}

/**
 * Bộ chuyển đổi thuần Kotlin giữa Domain Models và Map Firestore (dễ unit-test).
 */
object FirestoreClanMappers {

    fun memberToMap(member: Member): Map<String, Any?> = mapOf(
        "id" to member.id,
        "full_name" to member.fullName,
        "aliases" to member.aliases,
        "generation" to member.generation,
        "is_deceased" to member.isDeceased,
        "avatar_url" to member.avatarUrl,
        "phone" to member.phone,
        "zalo_link" to member.zaloLink,
        "facebook_url" to member.facebookUrl,
        "messenger_url" to member.messengerUrl,
        "lineage_side" to member.lineageSide.name,
        "location" to member.location,
        "occupation" to member.occupation,
        "mentor_tags" to member.mentorTags,
        "is_mentor_available" to member.isMentorAvailable,
        "memorial_info" to member.memorialInfo?.let { info ->
            mapOf(
                "lunar_day" to info.lunarDay,
                "lunar_month" to info.lunarMonth,
                "is_leap_month" to info.isLeapMonth,
                "grave_lat" to info.graveLat,
                "grave_lng" to info.graveLng,
                "biography" to info.biography
            )
        }
    )

    @Suppress("UNCHECKED_CAST")
    fun docToMember(docId: String, data: Map<String, Any?>?): Member? {
        if (data == null) return null
        val fullName = (data["full_name"] as? String)?.takeIf { it.isNotBlank() } ?: return null
        val memorialMap = data["memorial_info"] as? Map<String, Any?>
        val memorialInfo = memorialMap?.let { m ->
            val lDay = (m["lunar_day"] as? Number)?.toInt() ?: return@let null
            val lMonth = (m["lunar_month"] as? Number)?.toInt() ?: return@let null
            MemorialInfo(
                lunarDay = lDay,
                lunarMonth = lMonth,
                isLeapMonth = m["is_leap_month"] as? Boolean ?: false,
                graveLat = (m["grave_lat"] as? Number)?.toDouble(),
                graveLng = (m["grave_lng"] as? Number)?.toDouble(),
                biography = m["biography"] as? String ?: ""
            )
        }
        val lineageSide = (data["lineage_side"] as? String)
            ?.let { runCatching { com.example.domain.model.LineageSide.valueOf(it) }.getOrNull() }
            ?: com.example.domain.model.LineageSide.PATERNAL
        return Member(
            id = (data["id"] as? String)?.takeIf { it.isNotBlank() } ?: docId,
            fullName = fullName,
            aliases = (data["aliases"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList(),
            generation = (data["generation"] as? Number)?.toInt() ?: 1,
            isDeceased = data["is_deceased"] as? Boolean ?: false,
            avatarUrl = data["avatar_url"] as? String ?: "",
            phone = data["phone"] as? String ?: "",
            zaloLink = data["zalo_link"] as? String ?: "",
            facebookUrl = data["facebook_url"] as? String ?: "",
            messengerUrl = data["messenger_url"] as? String ?: "",
            lineageSide = lineageSide,
            location = data["location"] as? String ?: "",
            occupation = data["occupation"] as? String ?: "",
            mentorTags = (data["mentor_tags"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList(),
            isMentorAvailable = data["is_mentor_available"] as? Boolean ?: false,
            memorialInfo = memorialInfo
        )
    }

    fun relationshipToMap(rel: Relationship): Map<String, Any> = mapOf(
        "id" to rel.id,
        "from_member_id" to rel.fromMemberId,
        "to_member_id" to rel.toMemberId,
        "relation_type" to rel.relationType.name
    )

    fun docToRelationship(docId: String, data: Map<String, Any>?): Relationship? {
        if (data == null) return null
        val fromId = (data["from_member_id"] as? String)?.takeIf { it.isNotBlank() } ?: return null
        val toId = (data["to_member_id"] as? String)?.takeIf { it.isNotBlank() } ?: return null
        val typeStr = data["relation_type"] as? String ?: return null
        val type = runCatching { RelationType.valueOf(typeStr) }.getOrNull() ?: return null
        return Relationship(
            id = (data["id"] as? String)?.takeIf { it.isNotBlank() } ?: docId,
            fromMemberId = fromId,
            toMemberId = toId,
            relationType = type
        )
    }

    fun tetScheduleToMap(schedule: TetSchedule): Map<String, Any> = mapOf(
        "id" to schedule.id,
        "title" to schedule.title,
        "start_time" to schedule.startTimeIso,
        "stops" to schedule.stops,
        "leader_name" to schedule.leaderName,
        "participants" to schedule.participants.map { p ->
            mapOf(
                "member_id" to p.memberId,
                "member_name" to p.memberName,
                "status" to p.status.name
            )
        }
    )

    @Suppress("UNCHECKED_CAST")
    fun docToTetSchedule(docId: String, data: Map<String, Any>?): TetSchedule? {
        if (data == null) return null
        val title = (data["title"] as? String)?.takeIf { it.isNotBlank() } ?: return null
        val participantsRaw = data["participants"] as? List<*> ?: emptyList<Any>()
        val participants = participantsRaw.mapNotNull { raw ->
            val m = raw as? Map<String, Any?> ?: return@mapNotNull null
            val memberId = (m["member_id"] as? String)?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
            val statusStr = m["status"] as? String ?: return@mapNotNull null
            val status = runCatching { RsvpStatus.valueOf(statusStr) }.getOrNull() ?: return@mapNotNull null
            TetParticipant(
                memberId = memberId,
                memberName = m["member_name"] as? String ?: "",
                status = status
            )
        }
        return TetSchedule(
            id = (data["id"] as? String)?.takeIf { it.isNotBlank() } ?: docId,
            title = title,
            startTimeIso = data["start_time"] as? String ?: "",
            stops = (data["stops"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList(),
            leaderName = data["leader_name"] as? String ?: "",
            participants = participants
        )
    }

    fun supportRequestToMap(req: SupportRequest, authorUid: String): Map<String, Any> = mapOf(
        "id" to req.id,
        "title" to req.title,
        "description" to req.description,
        "visibility" to req.visibility.name,
        "status" to req.status.name,
        "created_by" to req.createdBy,
        "created_by_name" to req.createdByName,
        "created_at" to req.createdAtMillis,
        "author_uid" to authorUid
    )

    fun docToSupportRequest(docId: String, data: Map<String, Any>?): SupportRequest? {
        if (data == null) return null
        val title = (data["title"] as? String)?.takeIf { it.isNotBlank() } ?: return null
        val visibility = (data["visibility"] as? String)
            ?.let { runCatching { SupportVisibility.valueOf(it) }.getOrNull() }
            ?: SupportVisibility.ALL_CLAN
        val status = (data["status"] as? String)
            ?.let { runCatching { SupportStatus.valueOf(it) }.getOrNull() }
            ?: SupportStatus.OPEN
        return SupportRequest(
            id = (data["id"] as? String)?.takeIf { it.isNotBlank() } ?: docId,
            title = title,
            description = data["description"] as? String ?: "",
            visibility = visibility,
            status = status,
            createdBy = data["created_by"] as? String ?: "",
            createdByName = data["created_by_name"] as? String ?: "",
            createdAtMillis = (data["created_at"] as? Number)?.toLong() ?: System.currentTimeMillis()
        )
    }

    fun knowledgeToMap(item: NgoTocKnowledge): Map<String, Any> = mapOf(
        "id" to item.id,
        "category" to item.category.name,
        "title" to item.title,
        "content_chunk" to item.contentChunk,
        "source_url" to item.sourceUrl,
        "keywords" to item.keywords
    )

    fun docToKnowledge(docId: String, data: Map<String, Any>?): NgoTocKnowledge? {
        if (data == null) return null
        val title = (data["title"] as? String)?.takeIf { it.isNotBlank() } ?: return null
        val category = (data["category"] as? String)
            ?.let { runCatching { KnowledgeCategory.valueOf(it) }.getOrNull() }
            ?: KnowledgeCategory.LICH_SU
        return NgoTocKnowledge(
            id = (data["id"] as? String)?.takeIf { it.isNotBlank() } ?: docId,
            category = category,
            title = title,
            contentChunk = data["content_chunk"] as? String ?: "",
            sourceUrl = data["source_url"] as? String ?: "https://ngotoc.vn/",
            keywords = (data["keywords"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList()
        )
    }
}
