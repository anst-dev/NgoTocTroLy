package com.example

import com.example.data.local.ClanSeedData
import com.example.domain.util.KinshipResolver
import com.example.domain.util.SolarDate
import com.example.domain.util.VietnameseLunarCalendar
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ExampleUnitTest {

    @Test
    fun tet2027LunarToSolar_matchesOfficialVietnamCalendar() {
        // Mùng 1 Tết Đinh Mùi 2027 tại Việt Nam (UTC+7) là ngày 06/02/2027 Dương lịch
        val solar = VietnameseLunarCalendar.convertLunar2Solar(
            lunarDay = 1,
            lunarMonth = 1,
            lunarYear = 2027,
            isLeapMonth = false
        )
        assertEquals(SolarDate(day = 6, month = 2, year = 2027), solar)
    }

    @Test
    fun nextMemorialOccurrence_returnsNonNegativeDaysRemaining() {
        val occurrence = VietnameseLunarCalendar.nextMemorialOccurrence(
            lunarDay = 15,
            lunarMonth = 7,
            isLeapMonth = false,
            fromDate = SolarDate(day = 4, month = 12, year = 2026)
        )
        assertTrue(occurrence.daysRemaining >= 0)
        assertEquals(2027, occurrence.solarDate.year)
    }

    @Test
    fun kinshipResolver_matchesAliasesWithoutDiacritics() {
        val members = ClanSeedData.initialMembers()
        val matches = KinshipResolver.findMatchingMembers("ong cuoi", members)
        assertTrue(matches.isNotEmpty())
        assertEquals("Ngô Văn An", matches.first().fullName)
    }

    @Test
    fun kinshipResolver_calculatesGrandfatherDirectRelation() {
        val members = ClanSeedData.initialMembers()
        val relationships = ClanSeedData.initialRelationships()
        val anhMinh = members.first { it.id == "m_anh_minh" }
        val ongNoi = members.first { it.id == "m_ong_noi" }

        val resolved = KinshipResolver.resolveRelation(
            requester = anhMinh,
            target = ongNoi,
            allMembers = members,
            relationships = relationships
        )
        assertTrue(resolved.suggestedAddressing.contains("Ông"))
    }
}
