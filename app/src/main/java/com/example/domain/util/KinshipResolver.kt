package com.example.domain.util

import com.example.domain.model.Member
import com.example.domain.model.MemberWithRelation
import com.example.domain.model.RelationType
import com.example.domain.model.Relationship
import java.text.Normalizer

/**
 * Công cụ chuẩn hóa tiếng Việt (bỏ dấu), tìm kiếm khớp cả full_name và aliases,
 * và suy luận vai vế xưng hô theo đồ thị quan hệ gia phả (relationships + generation).
 */
object KinshipResolver {

    fun normalizeVietnamese(input: String): String {
        val decomposed = Normalizer.normalize(input.lowercase().trim(), Normalizer.Form.NFD)
        return decomposed
            .replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
            .replace('đ', 'd')
            .replace(Regex("\\s+"), " ")
    }

    private val GENERIC_CLAN_TOKENS = setOf(
        "ngo", "nguyen", "tran", "le", "pham", "hoang", "van", "thi", "duc", "quang",
        "ong", "ba", "chu", "co", "bac", "anh", "chi", "em", "chau", "cu", "be"
    )

    /**
     * Tìm kiếm thành viên khớp cả `full_name` và mảng `aliases` (không phân biệt dấu).
     * Tránh khớp nhầm chỉ vì trùng họ "Ngô" hoặc tên đệm phổ biến.
     */
    fun findMatchingMembers(query: String, members: List<Member>): List<Member> {
        val normalizedQuery = normalizeVietnamese(query)
        if (normalizedQuery.isBlank()) return emptyList()

        val queryTokens = normalizedQuery.split(" ").filter { it.length >= 2 }
        val distinctiveQueryTokens = queryTokens.filter { it !in GENERIC_CLAN_TOKENS }

        val scored = members.mapNotNull { member ->
            val normName = normalizeVietnamese(member.fullName)
            val nameTokens = normName.split(" ").filter { it.length >= 2 }
            val givenNameToken = nameTokens.lastOrNull().orEmpty()
            val normAliases = member.aliases.map { normalizeVietnamese(it) }

            val score = when {
                normName == normalizedQuery || normAliases.any { it == normalizedQuery } -> 100
                normName.contains(normalizedQuery) && distinctiveQueryTokens.isNotEmpty() -> 85
                normAliases.any { it.contains(normalizedQuery) } && distinctiveQueryTokens.isNotEmpty() -> 85
                normalizedQuery.contains(normName) -> 80
                normAliases.any { it.length >= 4 && normalizedQuery.contains(it) } -> 75
                else -> {
                    if (distinctiveQueryTokens.isEmpty()) {
                        0
                    } else {
                        val exactGivenMatch = givenNameToken.isNotBlank() &&
                            distinctiveQueryTokens.any { it == givenNameToken }
                        val distinctiveAliasMatches = normAliases.count { alias ->
                            val aliasWords = alias.split(" ").filter { it !in GENERIC_CLAN_TOKENS && it.length >= 2 }
                            aliasWords.isNotEmpty() && aliasWords.any { aw -> distinctiveQueryTokens.any { it == aw } }
                        }
                        val matchedDistinctiveCount = distinctiveQueryTokens.count { qt ->
                            nameTokens.any { it == qt } ||
                                normAliases.any { alias -> alias.split(" ").any { it == qt } }
                        }
                        val ratio = matchedDistinctiveCount.toFloat() / distinctiveQueryTokens.size.toFloat()
                        when {
                            exactGivenMatch && ratio >= 0.5f -> 65 + matchedDistinctiveCount * 10
                            distinctiveAliasMatches > 0 && ratio >= 0.5f -> 60 + distinctiveAliasMatches * 10
                            else -> 0
                        }
                    }
                }
            }
            if (score > 0) member to score else null
        }
        return scored.sortedByDescending { it.second }.map { it.first }
    }

    /**
     * Tính cách xưng hô và mô tả vai vế giữa requester và target dựa trên đồ thị relationships và generation.
     */
    fun resolveRelation(
        requester: Member?,
        target: Member,
        allMembers: List<Member>,
        relationships: List<Relationship>
    ): MemberWithRelation {
        if (requester == null) {
            return MemberWithRelation(
                member = target,
                suggestedAddressing = "Thành viên Đời thứ ${target.generation}",
                relationSummary = "Chưa xác định người tra cứu — Đời thứ ${target.generation} chi họ Ngô."
            )
        }
        if (requester.id == target.id) {
            return MemberWithRelation(
                member = target,
                suggestedAddressing = "Chính bạn",
                relationSummary = "Hồ sơ của bạn trong gia phả (Đời thứ ${target.generation})."
            )
        }

        // Kiểm tra quan hệ trực tiếp trước
        val directToTarget = relationships.firstOrNull {
            it.fromMemberId == requester.id && it.toMemberId == target.id
        }
        val directFromTarget = relationships.firstOrNull {
            it.fromMemberId == target.id && it.toMemberId == requester.id
        }

        val memberMap = allMembers.associateBy { it.id }

        if (directToTarget != null) {
            return when (directToTarget.relationType) {
                RelationType.FATHER -> MemberWithRelation(target, "Gọi bằng Bố / Cha", "Cha ruột của ${requester.fullName} (Đời ${target.generation}).")
                RelationType.MOTHER -> MemberWithRelation(target, "Gọi bằng Mẹ", "Mẹ ruột của ${requester.fullName} (Đời ${target.generation}).")
                RelationType.SPOUSE -> MemberWithRelation(target, "Vợ / Chồng", "Bạn đời của ${requester.fullName} (Đời ${target.generation}).")
                RelationType.CHILD -> MemberWithRelation(target, "Gọi bằng Con", "Con của ${requester.fullName} (Đời ${target.generation}).")
            }
        }
        if (directFromTarget != null) {
            return when (directFromTarget.relationType) {
                RelationType.FATHER, RelationType.MOTHER ->
                    MemberWithRelation(target, "Gọi bằng Con", "Con của ${requester.fullName} (Đời ${target.generation}).")
                RelationType.SPOUSE ->
                    MemberWithRelation(target, "Vợ / Chồng", "Bạn đời của ${requester.fullName} (Đời ${target.generation}).")
                RelationType.CHILD ->
                    MemberWithRelation(target, "Gọi bằng Bố / Mẹ", "Bậc sinh thành của ${requester.fullName} (Đời ${target.generation}).")
            }
        }

        // Tìm cha/mẹ của requester để phân biệt nhánh trực hệ (Ông/Bà nội) với nhánh ngang (Bác/Chú/Cô)
        val requesterParents = findParentIds(requester.id, relationships)
        val targetParents = findParentIds(target.id, relationships)

        // Kiểm tra Ông / Bà nội hoặc Ông / Bà ngoại (cha mẹ của cha mẹ)
        val grandparents = requesterParents.flatMap { findParentIds(it, relationships) }.toSet()
        if (target.id in grandparents) {
            val aliasHint = target.aliases.firstOrNull()?.let { " ($it)" } ?: ""
            val isMaternal = target.lineageSide == com.example.domain.model.LineageSide.MATERNAL ||
                relationships.any {
                    it.fromMemberId == requester.id &&
                        it.relationType == RelationType.MOTHER &&
                        target.id in findParentIds(it.toMemberId, relationships)
                }
            val gpLabel = if (isMaternal) "Ông / Bà ngoại" else "Ông / Bà nội"
            val sideDesc = if (isMaternal) "bên Ngoại" else "bên Nội"
            return MemberWithRelation(
                member = target,
                suggestedAddressing = "Gọi bằng $gpLabel$aliasHint",
                relationSummary = "Bậc ông bà trực hệ $sideDesc (Đời ${target.generation}) của ${requester.fullName}."
            )
        }

        // Kiểm tra Cụ Tổ (cha mẹ của ông bà)
        val greatGrandparents = grandparents.flatMap { findParentIds(it, relationships) }.toSet()
        if (target.id in greatGrandparents) {
            val aliasHint = target.aliases.firstOrNull()?.let { " ($it)" } ?: ""
            return MemberWithRelation(
                member = target,
                suggestedAddressing = "Gọi bằng Cụ Tổ$aliasHint",
                relationSummary = "Bậc cụ trực hệ (Đời ${target.generation}) — cách ${requester.generation - target.generation} đời."
            )
        }

        // Kiểm tra Cháu nội / Cháu ngoại (target là con của con requester)
        val requesterChildren = findChildIds(requester.id, relationships)
        val grandchildren = requesterChildren.flatMap { findChildIds(it, relationships) }.toSet()
        if (target.id in grandchildren) {
            return MemberWithRelation(
                member = target,
                suggestedAddressing = "Gọi bằng Cháu nội",
                relationSummary = "Cháu trực hệ (Đời ${target.generation}) của ${requester.fullName}."
            )
        }

        // Kiểm tra Anh/Chị/Em ruột (cùng cha hoặc mẹ)
        if (requesterParents.isNotEmpty() && requesterParents.intersect(targetParents).isNotEmpty()) {
            val aliasHint = target.aliases.firstOrNull()
            val addressing = aliasHint?.let { "Anh/Chị/Em ruột ($it)" } ?: "Anh / Chị / Em ruột"
            return MemberWithRelation(
                member = target,
                suggestedAddressing = addressing,
                relationSummary = "Cùng bậc Đời ${target.generation}, chung cha/mẹ với ${requester.fullName}."
            )
        }

        // Fallback theo chênh lệch thế hệ (generation diff) + gợi ý alias & bên Nội/Ngoại
        val genDiff = requester.generation - target.generation
        val primaryAlias = target.aliases.firstOrNull()
        val isMaternalSide = target.lineageSide == com.example.domain.model.LineageSide.MATERNAL
        val sideSuffix = if (isMaternalSide) " (Bên Ngoại)" else ""
        val (addressing, summary) = when {
            genDiff >= 3 -> (
                "Kính gọi Cụ / Kỵ" + (primaryAlias?.let { " ($it)" } ?: "") to
                    "Bậc tiền bối đời ${target.generation}$sideSuffix, trên ${requester.fullName} $genDiff đời."
                )
            genDiff == 2 -> (
                (if (isMaternalSide) "Gọi bằng Ông / Bà ngoại" else "Gọi bằng Ông / Bà") + (primaryAlias?.let { " ($it)" } ?: "") to
                    "Bậc ông bà trong gia đình$sideSuffix (Đời ${target.generation}), trên 2 đời."
                )
            genDiff == 1 -> (
                (primaryAlias?.let { "Gọi bằng $it" }
                    ?: if (isMaternalSide) "Gọi bằng Cậu / Dì" else "Gọi bằng Bác / Chú / Cô") to
                    (if (isMaternalSide) "Bậc cậu dì bên Ngoại (Đời ${target.generation}), trên 1 đời."
                    else "Bậc chú bác cô trong chi họ (Đời ${target.generation}), trên 1 đời.")
                )
            genDiff == 0 -> (
                (primaryAlias?.let { "Xưng hô Anh/Chị/Em ($it)" }
                    ?: if (isMaternalSide) "Anh / Chị / Em họ bên Ngoại" else "Anh / Chị / Em họ cùng đời") to
                    "Cùng thế hệ Đời ${target.generation}$sideSuffix."
                )
            genDiff == -1 -> (
                "Gọi bằng Cháu" + (primaryAlias?.let { " ($it)" } ?: "") to
                    "Thế hệ con cháu (Đời ${target.generation})$sideSuffix, dưới ${requester.fullName} 1 đời."
                )
            else -> (
                "Gọi bằng Cháu / Chắt" to
                    "Thế hệ hậu duệ (Đời ${target.generation})$sideSuffix, dưới ${requester.fullName} ${-genDiff} đời."
                )
        }

        // Thêm thông tin cha/mẹ của target nếu có để tăng độ tin cậy gia phả
        val parentNames = targetParents.mapNotNull { memberMap[it]?.fullName }
        val enrichedSummary = if (parentNames.isNotEmpty()) {
            "$summary Con của ${parentNames.joinToString(" & ")}."
        } else {
            summary
        }

        return MemberWithRelation(
            member = target,
            suggestedAddressing = addressing,
            relationSummary = enrichedSummary
        )
    }

    private fun findParentIds(memberId: String, relationships: List<Relationship>): Set<String> {
        val fromDirect = relationships
            .filter { it.fromMemberId == memberId && (it.relationType == RelationType.FATHER || it.relationType == RelationType.MOTHER) }
            .map { it.toMemberId }
        val fromInverse = relationships
            .filter { it.toMemberId == memberId && it.relationType == RelationType.CHILD }
            .map { it.fromMemberId }
        return (fromDirect + fromInverse).toSet()
    }

    private fun findChildIds(memberId: String, relationships: List<Relationship>): Set<String> {
        val fromDirect = relationships
            .filter { it.fromMemberId == memberId && it.relationType == RelationType.CHILD }
            .map { it.toMemberId }
        val fromInverse = relationships
            .filter { it.toMemberId == memberId && (it.relationType == RelationType.FATHER || it.relationType == RelationType.MOTHER) }
            .map { it.fromMemberId }
        return (fromDirect + fromInverse).toSet()
    }
}
