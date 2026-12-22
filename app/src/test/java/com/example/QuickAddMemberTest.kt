package com.example

import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.RelationType
import com.example.ui.tree.buildRelationPreviewText
import com.example.ui.tree.computeAutoGeneration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class QuickAddMemberTest {

    private val anchorGen4 = Member(
        id = "m_anh_minh",
        fullName = "Ngô Đức Minh",
        generation = 4,
        lineageSide = LineageSide.PATERNAL
    )

    private val anchorGen1 = Member(
        id = "m_cu_to",
        fullName = "Cụ Tổ Ngô",
        generation = 1,
        lineageSide = LineageSide.PATERNAL
    )

    @Test
    fun computeAutoGeneration_calculatesExpectedGenerationForAllRelations() {
        assertEquals(5, computeAutoGeneration(anchorGen4, RelationType.FATHER))
        assertEquals(5, computeAutoGeneration(anchorGen4, RelationType.MOTHER))
        assertEquals(4, computeAutoGeneration(anchorGen4, RelationType.SPOUSE))
        assertEquals(3, computeAutoGeneration(anchorGen4, RelationType.CHILD))
        assertEquals(1, computeAutoGeneration(anchorGen1, RelationType.CHILD))
        assertEquals(5, computeAutoGeneration(null, RelationType.FATHER))
    }

    @Test
    fun buildRelationPreviewText_displaysClearVietnameseSummary() {
        val childPreview = buildRelationPreviewText(
            fullName = "Ngô Minh Khang",
            anchor = anchorGen4,
            relationType = RelationType.FATHER,
            generation = 5,
            lineageSide = LineageSide.PATERNAL
        )
        assertTrue(childPreview.contains("Ngô Minh Khang là Con của Ngô Đức Minh"))
        assertTrue(childPreview.contains("Đời 5"))

        val spousePreview = buildRelationPreviewText(
            fullName = "",
            anchor = anchorGen4,
            relationType = RelationType.SPOUSE,
            generation = 4,
            lineageSide = LineageSide.MATERNAL
        )
        assertTrue(spousePreview.contains("Người mới là Vợ / Chồng của Ngô Đức Minh"))
        assertTrue(spousePreview.contains("Đời 4"))

        val unlinkedPreview = buildRelationPreviewText(
            fullName = "Ngô Văn Tùng",
            anchor = null,
            relationType = RelationType.FATHER,
            generation = 5,
            lineageSide = LineageSide.PATERNAL
        )
        assertTrue(unlinkedPreview.contains("chưa gắn nhánh"))
    }
}
