package com.example.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.MemorialInfo
import com.example.domain.model.NgoTocKnowledge
import com.example.domain.model.RelationType
import com.example.domain.model.Relationship
import com.example.domain.model.SupportRequest
import com.example.domain.model.SupportStatus
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetParticipant
import com.example.domain.model.TetSchedule

@Entity(tableName = "members")
data class MemberEntity(
    @PrimaryKey val id: String,
    val fullName: String,
    val aliases: List<String>,
    val generation: Int,
    val isDeceased: Boolean,
    val avatarUrl: String,
    val phone: String,
    val zaloLink: String,
    val facebookUrl: String = "",
    val messengerUrl: String = "",
    val lineageSide: LineageSide = LineageSide.PATERNAL,
    val location: String,
    val occupation: String,
    val mentorTags: List<String>,
    val isMentorAvailable: Boolean,
    val memorialInfo: MemorialInfo?
)

@Entity(tableName = "relationships")
data class RelationshipEntity(
    @PrimaryKey val id: String,
    val fromMemberId: String,
    val toMemberId: String,
    val relationType: RelationType
)

@Entity(tableName = "tet_schedules")
data class TetScheduleEntity(
    @PrimaryKey val id: String,
    val title: String,
    val startTimeIso: String,
    val stops: List<String>,
    val leaderName: String,
    val participants: List<TetParticipant>
)

@Entity(tableName = "support_requests")
data class SupportRequestEntity(
    @PrimaryKey val id: String,
    val title: String,
    val description: String,
    val visibility: SupportVisibility,
    val status: SupportStatus,
    val createdBy: String,
    val createdByName: String,
    val createdAtMillis: Long
)

@Entity(tableName = "ngotoc_knowledge")
data class NgoTocKnowledgeEntity(
    @PrimaryKey val id: String,
    val category: KnowledgeCategory,
    val title: String,
    val contentChunk: String,
    val sourceUrl: String,
    val keywords: List<String>
)

// Mappers Entity <-> Domain
fun MemberEntity.toDomain() = Member(
    id = id,
    fullName = fullName,
    aliases = aliases,
    generation = generation,
    isDeceased = isDeceased,
    avatarUrl = avatarUrl,
    phone = phone,
    zaloLink = zaloLink,
    facebookUrl = facebookUrl,
    messengerUrl = messengerUrl,
    lineageSide = lineageSide,
    location = location,
    occupation = occupation,
    mentorTags = mentorTags,
    isMentorAvailable = isMentorAvailable,
    memorialInfo = memorialInfo
)

fun Member.toEntity() = MemberEntity(
    id = id,
    fullName = fullName,
    aliases = aliases,
    generation = generation,
    isDeceased = isDeceased,
    avatarUrl = avatarUrl,
    phone = phone,
    zaloLink = zaloLink,
    facebookUrl = facebookUrl,
    messengerUrl = messengerUrl,
    lineageSide = lineageSide,
    location = location,
    occupation = occupation,
    mentorTags = mentorTags,
    isMentorAvailable = isMentorAvailable,
    memorialInfo = memorialInfo
)

fun RelationshipEntity.toDomain() = Relationship(
    id = id,
    fromMemberId = fromMemberId,
    toMemberId = toMemberId,
    relationType = relationType
)

fun Relationship.toEntity() = RelationshipEntity(
    id = id,
    fromMemberId = fromMemberId,
    toMemberId = toMemberId,
    relationType = relationType
)

fun TetScheduleEntity.toDomain() = TetSchedule(
    id = id,
    title = title,
    startTimeIso = startTimeIso,
    stops = stops,
    leaderName = leaderName,
    participants = participants
)

fun TetSchedule.toEntity() = TetScheduleEntity(
    id = id,
    title = title,
    startTimeIso = startTimeIso,
    stops = stops,
    leaderName = leaderName,
    participants = participants
)

fun SupportRequestEntity.toDomain() = SupportRequest(
    id = id,
    title = title,
    description = description,
    visibility = visibility,
    status = status,
    createdBy = createdBy,
    createdByName = createdByName,
    createdAtMillis = createdAtMillis
)

fun SupportRequest.toEntity() = SupportRequestEntity(
    id = id,
    title = title,
    description = description,
    visibility = visibility,
    status = status,
    createdBy = createdBy,
    createdByName = createdByName,
    createdAtMillis = createdAtMillis
)

fun NgoTocKnowledgeEntity.toDomain() = NgoTocKnowledge(
    id = id,
    category = category,
    title = title,
    contentChunk = contentChunk,
    sourceUrl = sourceUrl,
    keywords = keywords
)

fun NgoTocKnowledge.toEntity() = NgoTocKnowledgeEntity(
    id = id,
    category = category,
    title = title,
    contentChunk = contentChunk,
    sourceUrl = sourceUrl,
    keywords = keywords
)
