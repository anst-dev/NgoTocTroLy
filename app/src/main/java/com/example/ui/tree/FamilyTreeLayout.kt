package com.example.ui.tree

import com.example.domain.model.Member
import com.example.domain.model.RelationType
import com.example.domain.model.Relationship
import kotlin.math.max

data class TreeNodeLayout(
    val member: Member,
    val xDp: Float,
    val yDp: Float,
    val widthDp: Float,
    val heightDp: Float
) {
    val centerXDp: Float get() = xDp + widthDp / 2f
    val centerYDp: Float get() = yDp + heightDp / 2f
    val topCenterYDp: Float get() = yDp
    val bottomCenterYDp: Float get() = yDp + heightDp
}

data class SpouseLink(
    val leftMemberId: String,
    val rightMemberId: String,
    val startXDp: Float,
    val endXDp: Float,
    val yDp: Float
)

data class ParentChildLink(
    val childId: String,
    val parentAnchorXDp: Float,
    val parentAnchorYDp: Float,
    val childTopXDp: Float,
    val childTopYDp: Float
)

data class GenerationBand(
    val generation: Int,
    val yDp: Float,
    val memberCount: Int
)

data class FamilyTreeGraphLayout(
    val nodes: List<TreeNodeLayout>,
    val spouseLinks: List<SpouseLink>,
    val parentChildLinks: List<ParentChildLink>,
    val generationBands: List<GenerationBand>,
    val canvasWidthDp: Float,
    val canvasHeightDp: Float
)

/**
 * Bộ tính toán tọa độ Sơ đồ Gia phả theo từng đời (Generation-tiered layout):
 * - Xếp cặp vợ chồng cạnh nhau trong cùng thế hệ.
 * - Sắp xếp con cháu gần trục tọa độ của cha/mẹ để các nhánh nối gọn gàng, ít cắt nhau.
 */
object FamilyTreeLayoutEngine {
    const val NODE_WIDTH_DP = 176f
    const val NODE_HEIGHT_DP = 108f
    private const val SPOUSE_GAP_DP = 28f
    private const val SIBLING_GAP_DP = 44f
    private const val ROW_VERTICAL_GAP_DP = 76f
    private const val LEFT_GUTTER_DP = 84f
    private const val RIGHT_PADDING_DP = 64f
    private const val TOP_PADDING_DP = 36f
    private const val BOTTOM_PADDING_DP = 96f

    fun buildLayout(
        members: List<Member>,
        relationships: List<Relationship>
    ): FamilyTreeGraphLayout {
        if (members.isEmpty()) {
            return FamilyTreeGraphLayout(
                nodes = emptyList(),
                spouseLinks = emptyList(),
                parentChildLinks = emptyList(),
                generationBands = emptyList(),
                canvasWidthDp = 400f,
                canvasHeightDp = 400f
            )
        }

        val memberMap = members.associateBy { it.id }

        // Bản đồ vợ/chồng 2 chiều
        val spouseMap = mutableMapOf<String, String>()
        relationships.filter { it.relationType == RelationType.SPOUSE }.forEach { rel ->
            if (rel.fromMemberId in memberMap && rel.toMemberId in memberMap) {
                spouseMap.putIfAbsent(rel.fromMemberId, rel.toMemberId)
                spouseMap.putIfAbsent(rel.toMemberId, rel.fromMemberId)
            }
        }

        // Bản đồ con -> danh sách cha/mẹ
        val parentsOf = mutableMapOf<String, MutableList<String>>()
        relationships.forEach { rel ->
            when (rel.relationType) {
                RelationType.FATHER, RelationType.MOTHER -> {
                    if (rel.fromMemberId in memberMap && rel.toMemberId in memberMap) {
                        parentsOf.getOrPut(rel.fromMemberId) { mutableListOf() }.add(rel.toMemberId)
                    }
                }
                RelationType.CHILD -> {
                    if (rel.fromMemberId in memberMap && rel.toMemberId in memberMap) {
                        parentsOf.getOrPut(rel.toMemberId) { mutableListOf() }.add(rel.fromMemberId)
                    }
                }
                RelationType.SPOUSE -> Unit
            }
        }

        val generations = members.map { it.generation }.distinct().sorted()
        val nodeById = mutableMapOf<String, TreeNodeLayout>()
        val generationBands = mutableListOf<GenerationBand>()

        // Tính trước chiều rộng từng hàng để căn giữa toàn bộ sơ đồ
        data class RowUnits(val generation: Int, val units: List<List<Member>>, val totalWidthDp: Float)

        val rows = mutableListOf<RowUnits>()
        val tempCenterX = mutableMapOf<String, Float>()

        generations.forEach { gen ->
            val genMembers = members.filter { it.generation == gen }
            val visited = mutableSetOf<String>()
            val units = mutableListOf<List<Member>>()

            // Sắp xếp thành viên theo trung bình tọa độ X của cha/mẹ ở đời trên để nhánh thẳng hàng
            val orderedGenMembers = genMembers.sortedWith(
                compareBy<Member> { member ->
                    val parentXs = parentsOf[member.id].orEmpty().mapNotNull { tempCenterX[it] }
                    if (parentXs.isNotEmpty()) parentXs.average().toFloat() else Float.MAX_VALUE
                }.thenBy { it.fullName }
            )

            orderedGenMembers.forEach { member ->
                if (member.id in visited) return@forEach
                visited.add(member.id)
                val spouseId = spouseMap[member.id]
                val spouse = spouseId?.let { memberMap[it] }
                if (spouse != null && spouse.generation == gen && spouse.id !in visited) {
                    visited.add(spouse.id)
                    units.add(listOf(member, spouse))
                } else {
                    units.add(listOf(member))
                }
            }

            var widthAcc = 0f
            units.forEachIndexed { idx, unit ->
                if (idx > 0) widthAcc += SIBLING_GAP_DP
                val unitWidth = if (unit.size == 2) {
                    NODE_WIDTH_DP * 2 + SPOUSE_GAP_DP
                } else {
                    NODE_WIDTH_DP
                }
                // Ghi nhớ tọa độ tương đối tạm thời cho đời dưới tham chiếu
                unit.forEachIndexed { uIdx, m ->
                    val offset = widthAcc + uIdx * (NODE_WIDTH_DP + SPOUSE_GAP_DP) + NODE_WIDTH_DP / 2f
                    tempCenterX[m.id] = offset
                }
                widthAcc += unitWidth
            }
            rows.add(RowUnits(gen, units, widthAcc))
        }

        val maxRowWidth = rows.maxOfOrNull { it.totalWidthDp } ?: NODE_WIDTH_DP
        val canvasWidthDp = max(620f, LEFT_GUTTER_DP + maxRowWidth + RIGHT_PADDING_DP)

        rows.forEachIndexed { rowIdx, row ->
            val yDp = TOP_PADDING_DP + rowIdx * (NODE_HEIGHT_DP + ROW_VERTICAL_GAP_DP)
            val usableWidth = canvasWidthDp - LEFT_GUTTER_DP - RIGHT_PADDING_DP
            var cursorX = LEFT_GUTTER_DP + ((usableWidth - row.totalWidthDp) / 2f).coerceAtLeast(0f)

            var rowMemberCount = 0
            row.units.forEachIndexed { uIdx, unit ->
                if (uIdx > 0) cursorX += SIBLING_GAP_DP
                unit.forEachIndexed { mIdx, member ->
                    if (mIdx > 0) cursorX += SPOUSE_GAP_DP
                    nodeById[member.id] = TreeNodeLayout(
                        member = member,
                        xDp = cursorX,
                        yDp = yDp,
                        widthDp = NODE_WIDTH_DP,
                        heightDp = NODE_HEIGHT_DP
                    )
                    cursorX += NODE_WIDTH_DP
                    rowMemberCount++
                }
            }
            generationBands.add(GenerationBand(row.generation, yDp, rowMemberCount))
        }

        val canvasHeightDp = max(
            520f,
            TOP_PADDING_DP + rows.size * NODE_HEIGHT_DP + (rows.size - 1).coerceAtLeast(0) * ROW_VERTICAL_GAP_DP + BOTTOM_PADDING_DP
        )

        // Dựng đường nối vợ - chồng
        val spouseLinks = mutableListOf<SpouseLink>()
        val seenPairs = mutableSetOf<String>()
        relationships.filter { it.relationType == RelationType.SPOUSE }.forEach { rel ->
            val a = nodeById[rel.fromMemberId] ?: return@forEach
            val b = nodeById[rel.toMemberId] ?: return@forEach
            val pairKey = listOf(a.member.id, b.member.id).sorted().joinToString("|")
            if (seenPairs.add(pairKey)) {
                val (left, right) = if (a.xDp <= b.xDp) a to b else b to a
                spouseLinks.add(
                    SpouseLink(
                        leftMemberId = left.member.id,
                        rightMemberId = right.member.id,
                        startXDp = left.xDp + left.widthDp,
                        endXDp = right.xDp,
                        yDp = left.centerYDp
                    )
                )
            }
        }

        // Dựng đường nối cha/mẹ -> con (ưu tiên điểm neo giữa cặp vợ chồng nếu có cả cha lẫn mẹ)
        val parentChildLinks = mutableListOf<ParentChildLink>()
        parentsOf.forEach { (childId, parentIds) ->
            val childNode = nodeById[childId] ?: return@forEach
            val parentNodes = parentIds.distinct().mapNotNull { nodeById[it] }
            if (parentNodes.isEmpty()) return@forEach

            val (anchorX, anchorY) = if (parentNodes.size >= 2) {
                val first = parentNodes[0]
                val second = parentNodes[1]
                val midX = (first.centerXDp + second.centerXDp) / 2f
                val maxBottom = max(first.bottomCenterYDp, second.bottomCenterYDp)
                midX to ((first.centerYDp + maxBottom) / 2f)
            } else {
                val single = parentNodes.first()
                single.centerXDp to single.bottomCenterYDp
            }

            parentChildLinks.add(
                ParentChildLink(
                    childId = childId,
                    parentAnchorXDp = anchorX,
                    parentAnchorYDp = anchorY,
                    childTopXDp = childNode.centerXDp,
                    childTopYDp = childNode.topCenterYDp
                )
            )
        }

        return FamilyTreeGraphLayout(
            nodes = nodeById.values.toList(),
            spouseLinks = spouseLinks,
            parentChildLinks = parentChildLinks,
            generationBands = generationBands,
            canvasWidthDp = canvasWidthDp,
            canvasHeightDp = canvasHeightDp
        )
    }
}
