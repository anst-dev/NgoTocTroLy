package com.example.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface NgoTocDao {
    // --- Tier 2: Private Clan DB ---

    @Query("SELECT * FROM members ORDER BY generation ASC, fullName ASC")
    fun observeMembers(): Flow<List<MemberEntity>>

    @Query("SELECT * FROM members ORDER BY generation ASC, fullName ASC")
    suspend fun getAllMembersOnce(): List<MemberEntity>

    @Query("SELECT COUNT(*) FROM members")
    suspend fun countMembers(): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMember(member: MemberEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMembers(members: List<MemberEntity>)

    @Query("SELECT * FROM relationships")
    fun observeRelationships(): Flow<List<RelationshipEntity>>

    @Query("SELECT * FROM relationships")
    suspend fun getAllRelationshipsOnce(): List<RelationshipEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRelationship(relationship: RelationshipEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertRelationships(relationships: List<RelationshipEntity>)

    @Query("SELECT * FROM tet_schedules ORDER BY startTimeIso ASC")
    fun observeTetSchedules(): Flow<List<TetScheduleEntity>>

    @Query("SELECT * FROM tet_schedules ORDER BY startTimeIso ASC")
    suspend fun getAllTetSchedulesOnce(): List<TetScheduleEntity>

    @Query("SELECT * FROM tet_schedules WHERE id = :id LIMIT 1")
    suspend fun getTetScheduleById(id: String): TetScheduleEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTetSchedule(schedule: TetScheduleEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTetSchedules(schedules: List<TetScheduleEntity>)

    @Query("SELECT * FROM support_requests ORDER BY createdAtMillis DESC")
    fun observeSupportRequests(): Flow<List<SupportRequestEntity>>

    @Query("SELECT * FROM support_requests ORDER BY createdAtMillis DESC")
    suspend fun getAllSupportRequestsOnce(): List<SupportRequestEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSupportRequest(request: SupportRequestEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSupportRequests(requests: List<SupportRequestEntity>)

    // --- Tier 1: Public RAG Knowledge (ngotoc.vn) — Tách biệt hoàn toàn khỏi Tier 2 ---

    @Query("SELECT * FROM ngotoc_knowledge")
    fun observeKnowledge(): Flow<List<NgoTocKnowledgeEntity>>

    @Query("SELECT * FROM ngotoc_knowledge")
    suspend fun getAllKnowledgeOnce(): List<NgoTocKnowledgeEntity>

    @Query("SELECT COUNT(*) FROM ngotoc_knowledge")
    suspend fun countKnowledge(): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertKnowledge(items: List<NgoTocKnowledgeEntity>)
}
