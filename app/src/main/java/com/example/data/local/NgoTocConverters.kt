package com.example.data.local

import androidx.room.TypeConverter
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.MemorialInfo
import com.example.domain.model.RelationType
import com.example.domain.model.SupportStatus
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetParticipant
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory

class NgoTocConverters {
    private val moshi: Moshi = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()

    private val stringListAdapter = moshi.adapter<List<String>>(
        Types.newParameterizedType(List::class.java, String::class.java)
    )

    private val participantListAdapter = moshi.adapter<List<TetParticipant>>(
        Types.newParameterizedType(List::class.java, TetParticipant::class.java)
    )

    private val memorialInfoAdapter = moshi.adapter(MemorialInfo::class.java)

    @TypeConverter
    fun fromStringList(value: List<String>?): String =
        stringListAdapter.toJson(value ?: emptyList())

    @TypeConverter
    fun toStringList(raw: String?): List<String> =
        if (raw.isNullOrBlank()) emptyList() else (stringListAdapter.fromJson(raw) ?: emptyList())

    @TypeConverter
    fun fromParticipantList(value: List<TetParticipant>?): String =
        participantListAdapter.toJson(value ?: emptyList())

    @TypeConverter
    fun toParticipantList(raw: String?): List<TetParticipant> =
        if (raw.isNullOrBlank()) emptyList() else (participantListAdapter.fromJson(raw) ?: emptyList())

    @TypeConverter
    fun fromMemorialInfo(value: MemorialInfo?): String? =
        value?.let { memorialInfoAdapter.toJson(it) }

    @TypeConverter
    fun toMemorialInfo(raw: String?): MemorialInfo? =
        if (raw.isNullOrBlank()) null else memorialInfoAdapter.fromJson(raw)

    @TypeConverter
    fun fromRelationType(value: RelationType): String = value.name

    @TypeConverter
    fun toRelationType(raw: String): RelationType =
        RelationType.entries.firstOrNull { it.name == raw } ?: RelationType.CHILD

    @TypeConverter
    fun fromSupportVisibility(value: SupportVisibility): String = value.name

    @TypeConverter
    fun toSupportVisibility(raw: String): SupportVisibility =
        SupportVisibility.entries.firstOrNull { it.name == raw } ?: SupportVisibility.ALL_CLAN

    @TypeConverter
    fun fromSupportStatus(value: SupportStatus): String = value.name

    @TypeConverter
    fun toSupportStatus(raw: String): SupportStatus =
        SupportStatus.entries.firstOrNull { it.name == raw } ?: SupportStatus.OPEN

    @TypeConverter
    fun fromKnowledgeCategory(value: KnowledgeCategory): String = value.name

    @TypeConverter
    fun toKnowledgeCategory(raw: String): KnowledgeCategory =
        KnowledgeCategory.entries.firstOrNull { it.name == raw } ?: KnowledgeCategory.LICH_SU

    @TypeConverter
    fun fromLineageSide(value: com.example.domain.model.LineageSide): String = value.name

    @TypeConverter
    fun toLineageSide(raw: String?): com.example.domain.model.LineageSide =
        com.example.domain.model.LineageSide.entries.firstOrNull { it.name == raw }
            ?: com.example.domain.model.LineageSide.PATERNAL
}
