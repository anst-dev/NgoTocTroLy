package com.example.data.local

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
import com.example.domain.util.VietnameseLunarCalendar

/**
 * Dữ liệu mẫu khởi tạo 2 tầng tách biệt:
 * - Tầng 1 (Public RAG): Tri thức công khai trích từ https://ngotoc.vn/ (chờ đồng bộ RAG nội bộ).
 * - Tầng 2 (Private DB): Dữ liệu nội bộ chi họ Ngô gia đình (5 đời, ngày giỗ Âm lịch chuẩn hóa).
 */
object ClanSeedData {

    fun initialMembers(): List<Member> {
        // Tính ngày Âm lịch hiện tại để đặt 2 ngày giỗ mẫu rơi vào sắp tới trong vòng 5–22 ngày
        // giúp người dùng trải nghiệm ngay tính năng quy đổi Âm-Dương chính xác cho "Giỗ sắp tới".
        val todaySolar = VietnameseLunarCalendar.todaySolarVietnam()
        val nearLunar1 = VietnameseLunarCalendar.convertSolar2Lunar(
            dd = todaySolar.day,
            mm = todaySolar.month,
            yy = todaySolar.year
        )
        val upcomingDay1 = ((nearLunar1.day + 5 - 1) % 28) + 1
        val upcomingMonth1 = if (nearLunar1.day + 5 > 28) ((nearLunar1.month % 12) + 1) else nearLunar1.month

        val upcomingDay2 = ((nearLunar1.day + 18 - 1) % 28) + 1
        val upcomingMonth2 = if (nearLunar1.day + 18 > 28) ((nearLunar1.month % 12) + 1) else nearLunar1.month

        return listOf(
            Member(
                id = "m_cu_to",
                fullName = "Ngô Đình Khôi",
                aliases = listOf("Cụ Tổ Đời 1", "Cụ Khôi", "Ông Cố Khôi"),
                generation = 1,
                isDeceased = true,
                location = "Nam Đàn, Nghệ An",
                occupation = "Thầy đồ khai canh chi họ",
                memorialInfo = MemorialInfo(
                    lunarDay = upcomingDay2,
                    lunarMonth = upcomingMonth2,
                    isLeapMonth = false,
                    graveLat = 18.6982,
                    graveLng = 105.5024,
                    biography = "Cụ thủy tổ lập nên chi họ Ngô tại xã Kim Liên, huyện Nam Đàn, Nghệ An. Nổi tiếng hiếu học và đức độ trong vùng."
                )
            ),
            Member(
                id = "m_ong_noi",
                fullName = "Ngô Văn Phúc",
                aliases = listOf("Ông Nội", "Cụ Phúc", "Ông Phúc"),
                generation = 2,
                isDeceased = true,
                location = "TP. Vinh, Nghệ An",
                occupation = "Cán bộ giáo dục về hưu",
                memorialInfo = MemorialInfo(
                    lunarDay = upcomingDay1,
                    lunarMonth = upcomingMonth1,
                    isLeapMonth = false,
                    graveLat = 18.6795,
                    graveLng = 105.6813,
                    biography = "Cả đời gắn bó với sự nghiệp trồng người tại Nghệ An, người gìn giữ cuốn gia phả chữ Hán-Nôm của chi họ."
                )
            ),
            Member(
                id = "m_ba_noi",
                fullName = "Nguyễn Thị Hoa",
                aliases = listOf("Bà Nội", "Bà Phúc"),
                generation = 2,
                isDeceased = true,
                location = "TP. Vinh, Nghệ An",
                occupation = "Nội trợ & Buôn bán vải",
                memorialInfo = MemorialInfo(
                    lunarDay = 15,
                    lunarMonth = 7,
                    isLeapMonth = false,
                    graveLat = 18.6798,
                    graveLng = 105.6819,
                    biography = "Người bà tần tảo nuôi dạy 3 người con trưởng thành, luôn căn dặn con cháu giữ hòa khí và đùm bọc nhau."
                )
            ),
            Member(
                id = "m_bac_ca",
                fullName = "Ngô Văn Hùng",
                aliases = listOf("Bác Cả", "Ông Hùng", "Trưởng tộc nhánh"),
                generation = 3,
                isDeceased = false,
                phone = "0912345601",
                zaloLink = "https://zalo.me/0912345601",
                facebookUrl = "https://www.facebook.com/ngovanhung.vinh",
                messengerUrl = "https://m.me/ngovanhung.vinh",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "TP. Vinh, Nghệ An",
                occupation = "Nguyên Trưởng phòng Nông nghiệp",
                mentorTags = listOf("Nông nghiệp", "Gia phả chi họ", "Nghi lễ cổ truyền"),
                isMentorAvailable = true
            ),
            Member(
                id = "m_chu_ba",
                fullName = "Ngô Văn An",
                aliases = listOf("Chú Ba", "Ông Cuội", "Chú An"),
                generation = 3,
                isDeceased = false,
                phone = "0912345603",
                zaloLink = "https://zalo.me/0912345603",
                facebookUrl = "https://www.facebook.com/ngovanan.xaydung",
                messengerUrl = "https://m.me/ngovanan.xaydung",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "Nghệ An",
                occupation = "Kỹ sư xây dựng",
                mentorTags = listOf("Xây dựng", "Thủ tục đất đai", "Sửa chữa nhà thờ họ"),
                isMentorAvailable = true
            ),
            Member(
                id = "m_co_ut",
                fullName = "Ngô Thị Mai",
                aliases = listOf("Cô Út", "Bà Mai", "Bác sĩ Mai"),
                generation = 3,
                isDeceased = false,
                phone = "0988112233",
                zaloLink = "https://zalo.me/0988112233",
                facebookUrl = "https://www.facebook.com/bs.ngothimai",
                messengerUrl = "https://m.me/bs.ngothimai",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "Cầu Giấy, Hà Nội",
                occupation = "Bác sĩ Chuyên khoa II Nội tổng hợp",
                mentorTags = listOf("Y tế", "Sức khỏe người cao tuổi", "Dinh dưỡng"),
                isMentorAvailable = true
            ),
            Member(
                id = "m_anh_minh",
                fullName = "Ngô Đức Minh",
                aliases = listOf("Anh Minh", "Minh IT", "Minh Trưởng đoàn"),
                generation = 4,
                isDeceased = false,
                phone = "0904556677",
                zaloLink = "https://zalo.me/0904556677",
                facebookUrl = "https://www.facebook.com/ngoducminh.dev",
                messengerUrl = "https://m.me/ngoducminh.dev",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "Thanh Xuân, Hà Nội",
                occupation = "Kỹ sư Phần mềm cao cấp",
                mentorTags = listOf("Công nghệ thông tin", "Lập trình", "Học bổng du học"),
                isMentorAvailable = true
            ),
            Member(
                id = "m_chi_huong",
                fullName = "Ngô Thu Hương",
                aliases = listOf("Chị Hương", "Hương Kế toán"),
                generation = 4,
                isDeceased = false,
                phone = "0938778899",
                zaloLink = "https://zalo.me/0938778899",
                facebookUrl = "https://www.facebook.com/ngothuhuong.kt",
                messengerUrl = "https://m.me/ngothuhuong.kt",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "Quận 3, TP. Hồ Chí Minh",
                occupation = "Kế toán trưởng doanh nghiệp",
                mentorTags = listOf("Kế toán", "Thuế doanh nghiệp", "Tài chính cá nhân"),
                isMentorAvailable = true
            ),
            Member(
                id = "m_chau_lan",
                fullName = "Ngô Thị Lan",
                aliases = listOf("Cháu Lan", "Bé Lan", "Lan Út"),
                generation = 5,
                isDeceased = false,
                phone = "0977223344",
                zaloLink = "https://zalo.me/0977223344",
                facebookUrl = "https://www.facebook.com/ngothilan.hcm",
                messengerUrl = "https://m.me/ngothilan.hcm",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "TP. Hồ Chí Minh",
                occupation = "Cử nhân Kế toán mới tốt nghiệp",
                mentorTags = emptyList(),
                isMentorAvailable = false
            ),
            Member(
                id = "m_chau_nam",
                fullName = "Ngô Quang Nam",
                aliases = listOf("Cháu Nam", "Cu Bi"),
                generation = 5,
                isDeceased = false,
                phone = "0966889900",
                zaloLink = "https://zalo.me/0966889900",
                facebookUrl = "https://www.facebook.com/ngoquangnam.dn",
                messengerUrl = "https://m.me/ngoquangnam.dn",
                lineageSide = com.example.domain.model.LineageSide.PATERNAL,
                location = "Hải Châu, Đà Nẵng",
                occupation = "Kỹ sư cầu đường",
                mentorTags = listOf("Xây dựng", "Cầu đường"),
                isMentorAvailable = true
            ),
            // Nhánh Bên Ngoại cá nhân hóa (Họ Trần bên mẹ)
            Member(
                id = "m_ong_ngoai",
                fullName = "Trần Văn Minh",
                aliases = listOf("Ông Ngoại", "Cụ Minh bên ngoại"),
                generation = 2,
                isDeceased = true,
                lineageSide = com.example.domain.model.LineageSide.MATERNAL,
                location = "Hưng Nguyên, Nghệ An",
                occupation = "Thầy thuốc Đông y",
                memorialInfo = MemorialInfo(
                    lunarDay = ((nearLunar1.day + 11 - 1) % 28) + 1,
                    lunarMonth = if (nearLunar1.day + 11 > 28) ((nearLunar1.month % 12) + 1) else nearLunar1.month,
                    isLeapMonth = false,
                    graveLat = 18.6512,
                    graveLng = 105.6230,
                    biography = "Ông ngoại cả đời bốc thuốc cứu người vùng Hưng Nguyên, luôn dặn con cháu giữ gìn tình thân hai bên nội ngoại."
                )
            ),
            Member(
                id = "m_ba_ngoai",
                fullName = "Lê Thị Lan",
                aliases = listOf("Bà Ngoại", "Bà Minh"),
                generation = 2,
                isDeceased = false,
                phone = "0913224466",
                zaloLink = "https://zalo.me/0913224466",
                lineageSide = com.example.domain.model.LineageSide.MATERNAL,
                location = "Hưng Nguyên, Nghệ An",
                occupation = "Nghỉ hưu (Sống cùng Cậu Tư)"
            ),
            Member(
                id = "m_me_thanh",
                fullName = "Trần Thị Thanh",
                aliases = listOf("Mẹ Thanh", "Bác gái Cả", "Bà Thanh"),
                generation = 3,
                isDeceased = false,
                phone = "0912887766",
                zaloLink = "https://zalo.me/0912887766",
                facebookUrl = "https://www.facebook.com/tranthithanh.vinh",
                messengerUrl = "https://m.me/tranthithanh.vinh",
                lineageSide = com.example.domain.model.LineageSide.MATERNAL,
                location = "TP. Vinh, Nghệ An",
                occupation = "Giáo viên Văn nghỉ hưu"
            ),
            Member(
                id = "m_cau_tu",
                fullName = "Trần Văn Dũng",
                aliases = listOf("Cậu Tư", "Cậu Dũng", "Ông Dũng ngoại"),
                generation = 3,
                isDeceased = false,
                phone = "0983554422",
                zaloLink = "https://zalo.me/0983554422",
                facebookUrl = "https://www.facebook.com/tranvandung.nghean",
                messengerUrl = "https://m.me/tranvandung.nghean",
                lineageSide = com.example.domain.model.LineageSide.MATERNAL,
                location = "Hưng Nguyên, Nghệ An",
                occupation = "Chủ cơ sở mộc mỹ nghệ",
                mentorTags = listOf("Kinh doanh", "Nội thất gỗ", "Tư vấn gia đình"),
                isMentorAvailable = true
            ),
            Member(
                id = "m_em_ho_ngoai",
                fullName = "Trần Minh Thư",
                aliases = listOf("Em Thư ngoại", "Bé Thư con Cậu Tư"),
                generation = 4,
                isDeceased = false,
                phone = "0949113355",
                zaloLink = "https://zalo.me/0949113355",
                facebookUrl = "https://www.facebook.com/tranminhthu.design",
                messengerUrl = "https://m.me/tranminhthu.design",
                lineageSide = com.example.domain.model.LineageSide.MATERNAL,
                location = "Quận 1, TP. Hồ Chí Minh",
                occupation = "Thiết kế đồ họa"
            )
        )
    }

    fun initialRelationships(): List<Relationship> = listOf(
        // Đời 1 -> Đời 2
        Relationship("r1", "m_ong_noi", "m_cu_to", RelationType.FATHER),
        Relationship("r2", "m_ong_noi", "m_ba_noi", RelationType.SPOUSE),
        // Đời 2 -> Đời 3 (Bên Nội)
        Relationship("r3", "m_bac_ca", "m_ong_noi", RelationType.FATHER),
        Relationship("r4", "m_bac_ca", "m_ba_noi", RelationType.MOTHER),
        Relationship("r5", "m_chu_ba", "m_ong_noi", RelationType.FATHER),
        Relationship("r6", "m_chu_ba", "m_ba_noi", RelationType.MOTHER),
        Relationship("r7", "m_co_ut", "m_ong_noi", RelationType.FATHER),
        Relationship("r8", "m_co_ut", "m_ba_noi", RelationType.MOTHER),
        // Đời 3 -> Đời 4 (Bên Nội)
        Relationship("r9", "m_anh_minh", "m_bac_ca", RelationType.FATHER),
        Relationship("r10", "m_chi_huong", "m_chu_ba", RelationType.FATHER),
        // Đời 4 -> Đời 5 (Bên Nội)
        Relationship("r11", "m_chau_lan", "m_chi_huong", RelationType.MOTHER),
        Relationship("r12", "m_chau_nam", "m_anh_minh", RelationType.FATHER),
        // Nhánh Bên Ngoại (Mẹ Trần Thị Thanh nối Bác Cả Ngô Văn Hùng & Anh Minh)
        Relationship("r13", "m_bac_ca", "m_me_thanh", RelationType.SPOUSE),
        Relationship("r14", "m_anh_minh", "m_me_thanh", RelationType.MOTHER),
        Relationship("r15", "m_ong_ngoai", "m_ba_ngoai", RelationType.SPOUSE),
        Relationship("r16", "m_me_thanh", "m_ong_ngoai", RelationType.FATHER),
        Relationship("r17", "m_me_thanh", "m_ba_ngoai", RelationType.MOTHER),
        Relationship("r18", "m_cau_tu", "m_ong_ngoai", RelationType.FATHER),
        Relationship("r19", "m_cau_tu", "m_ba_ngoai", RelationType.MOTHER),
        Relationship("r20", "m_em_ho_ngoai", "m_cau_tu", RelationType.FATHER)
    )

    fun initialTetSchedules(): List<TetSchedule> = listOf(
        TetSchedule(
            id = "tet_mung1",
            title = "Tuyến chúc Tết sáng Mùng 1",
            startTimeIso = "08:00 • Sáng Mùng 1 Tết (06/02/2027)",
            stops = listOf("Từ đường Chi họ Ngô", "Nhà Bác Cả (Ngô Văn Hùng)", "Nhà Chú Ba (Ông Cuội)", "Nhà Cô Út"),
            leaderName = "Anh Minh (Ngô Đức Minh)",
            participants = listOf(
                TetParticipant("m_bac_ca", "Bác Cả Hùng", RsvpStatus.JOINED),
                TetParticipant("m_chu_ba", "Chú Ba An", RsvpStatus.JOINED),
                TetParticipant("m_anh_minh", "Anh Minh", RsvpStatus.JOINED),
                TetParticipant("m_chau_nam", "Cháu Nam", RsvpStatus.JOINED)
            )
        ),
        TetSchedule(
            id = "tet_mung2",
            title = "Đoàn dâng hương & tảo mộ chiều Mùng 2",
            startTimeIso = "14:00 • Chiều Mùng 2 Tết (07/02/2027)",
            stops = listOf("Phần mộ Cụ Tổ Đời 1 (Nam Đàn)", "Phần mộ Ông Bà Nội (TP. Vinh)", "Gặp mặt con cháu xa quê"),
            leaderName = "Bác Cả (Ngô Văn Hùng)",
            participants = listOf(
                TetParticipant("m_bac_ca", "Bác Cả Hùng", RsvpStatus.JOINED),
                TetParticipant("m_co_ut", "Cô Út Mai", RsvpStatus.JOINED),
                TetParticipant("m_chi_huong", "Chị Hương", RsvpStatus.DECLINED)
            )
        )
    )

    fun initialSupportRequests(): List<SupportRequest> = listOf(
        SupportRequest(
            id = "sup_1",
            title = "Hỗ trợ tìm việc làm kế toán cho cháu Lan tại TP.HCM",
            description = "Cháu Ngô Thị Lan (Đời 5) mới tốt nghiệp loại Giỏi chuyên ngành Kế toán kiểm toán. Rất mong cô chú anh chị trong chi họ có đầu mối doanh nghiệp giới thiệu hoặc hướng dẫn phỏng vấn.",
            visibility = SupportVisibility.ALL_CLAN,
            status = SupportStatus.OPEN,
            createdBy = "m_chi_huong",
            createdByName = "Chị Hương (Ngô Thu Hương)",
            createdAtMillis = System.currentTimeMillis() - 86_400_000L * 2
        ),
        SupportRequest(
            id = "sup_2",
            title = "Dự trù kinh phí tu sửa mái ngói Từ đường chi họ",
            description = "Qua mùa mưa vừa rồi, phần mái sau của Từ đường có hiện tượng dột nhẹ. Chú Ba (Kỹ sư xây dựng) đã khảo sát và đề nghị các Bô lão họp thống nhất phương án trùng tu trước dịp giỗ Tổ.",
            visibility = SupportVisibility.CORE_ELDERS_ONLY,
            status = SupportStatus.OPEN,
            createdBy = "m_chu_ba",
            createdByName = "Chú Ba (Ngô Văn An)",
            createdAtMillis = System.currentTimeMillis() - 86_400_000L * 5
        )
    )

    /**
     * Tầng 1 (Public RAG) — Nguồn công khai từ https://ngotoc.vn/
     * Tách biệt hoàn toàn khỏi Tầng 2 (Private DB).
     */
    fun initialNgoTocKnowledge(): List<NgoTocKnowledge> = listOf(
        NgoTocKnowledge(
            id = "k_lich_su_ngo_quyen",
            category = KnowledgeCategory.LICH_SU,
            title = "Đức Vương Ngô Quyền và chiến thắng Bạch Đằng năm 938",
            contentChunk = "Mùa đông năm 938, Đức Vương Ngô Quyền (898–944), người làng Đường Lâm (Sơn Tây, Hà Nội), đã bày trận địa cọc gỗ bịt sắt nhọn trên sông Bạch Đằng, đánh tan đạo quân Nam Hán do Lưu Hoằng Tháo chỉ huy. Chiến thắng vang dội này chấm dứt hơn một nghìn năm Bắc thuộc, mở ra kỷ nguyên độc lập tự chủ lâu dài cho dân tộc Việt Nam. Năm 939, Ngài xưng Vương, đóng đô ở Cổ Loa, khai mở triều Ngô và trở thành vị Tổ trung hưng của dân tộc.",
            sourceUrl = "https://ngotoc.vn/lich-su-ho-ngo-viet-nam",
            keywords = listOf("lịch sử", "ngô quyền", "bạch đằng", "938", "cổ loa", "tổ trung hưng", "họ ngô")
        ),
        NgoTocKnowledge(
            id = "k_di_tich_duong_lam",
            category = KnowledgeCategory.DI_TICH,
            title = "Đền thờ và Lăng Đức Vương Ngô Quyền tại Đường Lâm",
            contentChunk = "Quần thể Lăng và Đền thờ Đức Vương Ngô Quyền tọa lạc trên đồi Cấm, xã Đường Lâm, thị xã Sơn Tây, Hà Nội, hướng mặt ra cánh đồng và đầm Mông Phụ. Phía trước đền là rặng duối cổ nghìn năm tuổi tương truyền là nơi Ngô Quyền buộc voi chiến trước khi ra trận. Hằng năm vào ngày 18 tháng Giêng (ngày kỵ) và 12 tháng Ba Âm lịch (ngày sinh), con cháu họ Ngô cả nước đều hành hương về Đường Lâm dâng hương tưởng niệm.",
            sourceUrl = "https://ngotoc.vn/di-tich-tho-tu",
            keywords = listOf("di tích", "đền thờ", "lăng", "đường lâm", "sơn tây", "rặng duối", "thờ tự")
        ),
        NgoTocKnowledge(
            id = "k_danh_nhan_ngo_si_lien",
            category = KnowledgeCategory.DANH_NHAN,
            title = "Danh nhân sử học Ngô Sĩ Liên và bộ Đại Việt sử ký toàn thư",
            contentChunk = "Ngô Sĩ Liên (thế kỷ XV), quê ở xã Chúc Lý, huyện Chương Mỹ (Hà Nội), đỗ Tiến sĩ khoa Nhâm Tuất năm 1442 dưới triều Lê Thái Tông. Ông giữ chức Lễ bộ Hữu Thị lang kiêm Sử quán Tu soạn và là người biên soạn hoàn chỉnh bộ quốc sử Đại Việt sử ký toàn thư năm 1479. Tác phẩm đồ sộ gồm 15 quyển này là di sản sử học vô giá ghi chép xuyên suốt từ thời Hồng Bàng đến đầu triều Lê sơ.",
            sourceUrl = "https://ngotoc.vn/danh-nhan-ho-ngo",
            keywords = listOf("danh nhân", "ngô sĩ liên", "sử học", "đại việt sử ký toàn thư", "tiến sĩ")
        ),
        NgoTocKnowledge(
            id = "k_dai_pha_ho_ngo",
            category = KnowledgeCategory.DAI_PHA,
            title = "Khái quát Đại phả Họ Ngô Việt Nam qua các thời kỳ",
            contentChunk = "Họ Ngô Việt Nam là một dòng họ lớn có bề dày truyền thống văn hiến và yêu nước, phát tích từ vùng châu thổ sông Hồng và lan tỏa mạnh mẽ vào Thanh Hóa, Nghệ An, Hà Tĩnh, miền Trung và Nam Bộ. Theo Đại phả Họ Ngô Việt Nam, từ thủy tổ Tiền Ngô Vương cùng các danh thần như Ngô Miễn, Ngô Từ, Ngô Sĩ Liên, Ngô Thì Nhậm cho tới các nhà khoa học, văn nghệ sĩ hiện đại, tinh thần hiếu học và đoàn kết dòng tộc luôn được gìn giữ qua nhiều thế hệ.",
            sourceUrl = "https://ngotoc.vn/dai-pha",
            keywords = listOf("đại phả", "gia phả", "nguồn gốc", "ngô thì nhậm", "ngô từ", "nghệ an", "truyền thống")
        ),
        NgoTocKnowledge(
            id = "k_thong_bao_le_gio",
            category = KnowledgeCategory.THONG_BAO,
            title = "Thông báo Hội đồng Họ Ngô Việt Nam về Lễ giỗ Đức Vương Ngô Quyền",
            contentChunk = "Hội đồng Họ Ngô Việt Nam trân trọng thông báo tới các Hội đồng Họ Ngô tỉnh, thành phố và bà con dòng tộc về kế hoạch tổ chức Lễ dâng hương tưởng niệm ngày kỵ Đức Vương Ngô Quyền vào ngày 18 tháng Giêng Âm lịch tại Khu di tích Đường Lâm. Ban tổ chức khuyến khích các chi họ tổ chức đoàn con cháu về nguồn, kết nối giao lưu khuyến học khuyến tài giữa các thế hệ.",
            sourceUrl = "https://ngotoc.vn/thong-bao",
            keywords = listOf("thông báo", "hội đồng", "lễ giỗ", "18 tháng giêng", "khuyến học", "họp họ")
        )
    )
}
