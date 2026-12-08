package com.example.ui.directory

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Celebration
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Diversity3
import androidx.compose.material.icons.filled.VolunteerActivism
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.NgoTocKnowledge
import com.example.domain.model.Relationship
import com.example.domain.model.RichCardPayload
import com.example.domain.model.RsvpStatus
import com.example.domain.model.SupportRequest
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetSchedule
import com.example.domain.model.UpcomingMemorial
import com.example.domain.util.KinshipResolver
import com.example.ui.chat.components.HistoryStoryRichCard
import com.example.ui.chat.components.MemorialCardList
import com.example.ui.chat.components.MentorListRichCard
import com.example.ui.chat.components.SupportListRichCard
import com.example.ui.chat.components.TetRsvpRichCard
import com.example.ui.senior.SeniorContactsScreen

enum class DirectorySection(val labelRes: Int, val icon: ImageVector) {
    CONTACTS(R.string.hub_section_contacts, Icons.Filled.Contacts),
    MEMORIALS(R.string.hub_section_memorials, Icons.Filled.CalendarMonth),
    TET(R.string.hub_section_tet, Icons.Filled.Celebration),
    MENTORS(R.string.hub_section_mentors, Icons.Filled.Diversity3),
    SUPPORT(R.string.hub_section_support, Icons.Filled.VolunteerActivism),
    HISTORY(R.string.hub_section_history, Icons.Filled.AutoStories)
}

@Composable
fun ClanDirectoryScreen(
    upcomingMemorials: List<UpcomingMemorial>,
    tetSchedules: List<TetSchedule>,
    allMembers: List<Member>,
    relationships: List<Relationship>,
    supportRequests: List<SupportRequest>,
    knowledgeItems: List<NgoTocKnowledge>,
    activeMember: Member?,
    isAdminOrElder: Boolean,
    hideDeceasedInContacts: Boolean,
    selectedLineageFilter: LineageSide?,
    speakingMessageId: String?,
    onSelectLineageFilter: (LineageSide?) -> Unit,
    onOpenAiGenealogyImport: () -> Unit,
    onOpenPhoneContactLinker: () -> Unit,
    onOpenSettings: () -> Unit,
    onUpdateMemberContact: (
        memberId: String,
        phone: String,
        facebookUrl: String,
        messengerUrl: String,
        location: String,
        lineageSide: LineageSide,
        aliasesText: String
    ) -> Unit,
    onTetRsvpSelected: (scheduleId: String, status: RsvpStatus) -> Unit,
    onCreateTetSchedule: (title: String, startTime: String, stopsText: String, leaderName: String) -> Unit,
    onToggleSupportResolved: (requestId: String) -> Unit,
    onCreateSupportRequest: (title: String, description: String, visibility: SupportVisibility) -> Unit,
    onToggleSpeak: (id: String, textToRead: String) -> Unit,
    modifier: Modifier = Modifier
) {
    var selectedSection by remember { mutableStateOf(DirectorySection.CONTACTS) }
    var selectedMentorTopic by remember { mutableStateOf("Tất cả") }
    var selectedHistoryCategory by remember { mutableStateOf<KnowledgeCategory?>(null) }
    var showAddTetDialog by remember { mutableStateOf(false) }
    var showAddSupportDialog by remember { mutableStateOf(false) }

    val availableMentors = remember(allMembers, selectedMentorTopic) {
        val base = allMembers.filter { !it.isDeceased && it.isMentorAvailable }
        if (selectedMentorTopic == "Tất cả") {
            base
        } else {
            val normTopic = KinshipResolver.normalizeVietnamese(selectedMentorTopic)
            base.filter { mentor ->
                val corpus = KinshipResolver.normalizeVietnamese(
                    (mentor.mentorTags + mentor.occupation + mentor.location).joinToString(" ")
                )
                corpus.contains(normTopic)
            }
        }
    }

    val visibleSupportRequests = remember(supportRequests, isAdminOrElder) {
        if (isAdminOrElder) supportRequests
        else supportRequests.filter { it.visibility == SupportVisibility.ALL_CLAN }
    }

    val filteredHistory = remember(knowledgeItems, selectedHistoryCategory) {
        if (selectedHistoryCategory == null) knowledgeItems
        else knowledgeItems.filter { it.category == selectedHistoryCategory }
    }

    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 720.dp)
        ) {
            // Thanh chuyển 5 mục trực quan (không cần gõ chat)
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 1.dp
            ) {
                LazyRow(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("directory_section_bar"),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(DirectorySection.entries, key = { it.name }) { section ->
                        val selected = section == selectedSection
                        FilterChip(
                            selected = selected,
                            onClick = { selectedSection = section },
                            label = {
                                Text(
                                    text = stringResource(section.labelRes),
                                    style = MaterialTheme.typography.labelLarge
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = section.icon,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp)
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                selectedLeadingIconColor = MaterialTheme.colorScheme.primary
                            ),
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .testTag("directory_tab_${section.name.lowercase()}")
                        )
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            if (selectedSection == DirectorySection.CONTACTS) {
                SeniorContactsScreen(
                    allMembers = allMembers,
                    relationships = relationships,
                    activeMember = activeMember,
                    hideDeceased = hideDeceasedInContacts,
                    selectedLineageFilter = selectedLineageFilter,
                    onSelectLineageFilter = onSelectLineageFilter,
                    onOpenAiGenealogyImport = onOpenAiGenealogyImport,
                    onOpenPhoneContactLinker = onOpenPhoneContactLinker,
                    onOpenSettings = onOpenSettings,
                    onUpdateMemberContact = onUpdateMemberContact,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .testTag("directory_content_list"),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    when (selectedSection) {
                        DirectorySection.CONTACTS -> Unit
                        DirectorySection.MEMORIALS -> {
                        item(key = "memorial_section_header") {
                            SectionBannerHeader(
                                title = "Lịch Giỗ Tổ Tiên (${upcomingMemorials.size})",
                                subtitle = "Tự động quy đổi ngày Âm lịch sang Dương lịch gần nhất kèm chỉ đường Google Maps."
                            )
                        }
                        if (upcomingMemorials.isEmpty()) {
                            item { EmptyDirectoryHint("Chưa có ngày giỗ nào được ghi nhận trong gia phả.") }
                        } else {
                            item(key = "memorial_cards_all") {
                                MemorialCardList(memorials = upcomingMemorials)
                            }
                        }
                    }

                    DirectorySection.TET -> {
                        item(key = "tet_section_header") {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                SectionBannerHeader(
                                    title = "Tuyến Chúc Tết (${tetSchedules.size})",
                                    subtitle = "Bấm Tham gia / Bận trực tiếp hoặc chia sẻ nhanh sang Zalo.",
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            Button(
                                onClick = { showAddTetDialog = true },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp)
                                    .testTag("hub_add_tet_button")
                            ) {
                                Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Text("  " + stringResource(R.string.hub_add_tet_plan))
                            }
                        }
                        items(tetSchedules, key = { it.id }) { schedule ->
                            TetRsvpRichCard(
                                schedule = schedule,
                                activeMemberId = activeMember?.id,
                                onRsvpSelected = { status -> onTetRsvpSelected(schedule.id, status) }
                            )
                        }
                    }

                    DirectorySection.MENTORS -> {
                        item(key = "mentor_section_header") {
                            SectionBannerHeader(
                                title = "Mạng lưới Mentor Chi họ",
                                subtitle = "Kết nối 1 chạm với các cô chú, anh chị sẵn sàng tư vấn nghề nghiệp & đời sống."
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            val topics = listOf("Tất cả", "Xây dựng", "Kế toán", "Y tế", "Công nghệ", "Nông nghiệp")
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                items(topics) { topic ->
                                    FilterChip(
                                        selected = selectedMentorTopic == topic,
                                        onClick = { selectedMentorTopic = topic },
                                        label = { Text(topic) },
                                        modifier = Modifier.heightIn(min = 44.dp)
                                    )
                                }
                            }
                        }
                        if (availableMentors.isEmpty()) {
                            item { EmptyDirectoryHint("Chưa có Mentor khớp lĩnh vực \"$selectedMentorTopic\".") }
                        } else {
                            item(key = "mentor_list_card_hub") {
                                MentorListRichCard(
                                    queryTopic = selectedMentorTopic,
                                    mentors = availableMentors
                                )
                            }
                        }
                    }

                    DirectorySection.SUPPORT -> {
                        item(key = "support_section_header") {
                            SectionBannerHeader(
                                title = "Vòng tròn Hỗ trợ (${visibleSupportRequests.size})",
                                subtitle = if (isAdminOrElder) {
                                    "Đang hiển thị đầy đủ cả Toàn chi họ và mục riêng Chỉ Bô lão / Ban trị sự."
                                } else {
                                    "Đang hiển thị các yêu cầu phạm vi Toàn chi họ."
                                }
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Button(
                                onClick = { showAddSupportDialog = true },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp)
                                    .testTag("hub_add_support_button")
                            ) {
                                Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                Text("  " + stringResource(R.string.hub_add_support))
                            }
                        }
                        if (visibleSupportRequests.isEmpty()) {
                            item { EmptyDirectoryHint("Chưa có yêu cầu hỗ trợ nào.") }
                        } else {
                            item(key = "support_list_hub") {
                                SupportListRichCard(
                                    requests = visibleSupportRequests,
                                    canManageStatus = isAdminOrElder,
                                    onToggleResolved = onToggleSupportResolved
                                )
                            }
                        }
                    }

                    DirectorySection.HISTORY -> {
                        item(key = "history_section_header") {
                            SectionBannerHeader(
                                title = "Kho Tri thức Họ Ngô (ngotoc.vn)",
                                subtitle = "Tầng 1 công khai tách biệt hoàn toàn với gia phả nội bộ. Chạm để nghe kể chuyện."
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                item(key = "cat_all") {
                                    FilterChip(
                                        selected = selectedHistoryCategory == null,
                                        onClick = { selectedHistoryCategory = null },
                                        label = { Text("Tất cả") },
                                        modifier = Modifier.heightIn(min = 44.dp)
                                    )
                                }
                                items(KnowledgeCategory.entries, key = { it.name }) { cat ->
                                    FilterChip(
                                        selected = selectedHistoryCategory == cat,
                                        onClick = { selectedHistoryCategory = cat },
                                        label = { Text(cat.displayLabel) },
                                        modifier = Modifier.heightIn(min = 44.dp)
                                    )
                                }
                            }
                        }
                        items(filteredHistory, key = { it.id }) { item ->
                            val speakKey = "hub_history_${item.id}"
                            HistoryStoryRichCard(
                                messageId = speakKey,
                                knowledge = item,
                                sourceAttribution = RichCardPayload.MANDATORY_NGOTOC_ATTRIBUTION,
                                isCurrentlySpeaking = speakingMessageId == speakKey,
                                onTogglePlayAudio = { narration -> onToggleSpeak(speakKey, narration) }
                            )
                        }
                    }
                }
            }
            }
        }
    }

    if (showAddTetDialog) {
        CreateTetScheduleDialog(
            defaultLeader = activeMember?.fullName ?: "Anh Minh",
            onDismiss = { showAddTetDialog = false },
            onConfirm = { title, time, stops, leader ->
                onCreateTetSchedule(title, time, stops, leader)
                showAddTetDialog = false
            }
        )
    }

    if (showAddSupportDialog) {
        CreateSupportRequestDialog(
            onDismiss = { showAddSupportDialog = false },
            onConfirm = { title, desc, visibility ->
                onCreateSupportRequest(title, desc, visibility)
                showAddSupportDialog = false
            }
        )
    }
}

@Composable
private fun SectionBannerHeader(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier
) {
    Column(modifier = modifier.fillMaxWidth()) {
        Text(
            text = title,
            style = MaterialTheme.typography.headlineSmall,
            color = MaterialTheme.colorScheme.primary
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = subtitle,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun EmptyDirectoryHint(text: String) {
    Surface(
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
        shape = MaterialTheme.shapes.medium,
        modifier = Modifier.fillMaxWidth()
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(18.dp)
        )
    }
}

@Composable
private fun CreateTetScheduleDialog(
    defaultLeader: String,
    onDismiss: () -> Unit,
    onConfirm: (title: String, startTime: String, stopsText: String, leaderName: String) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var startTime by remember { mutableStateOf("08:30 • Sáng Mùng 2 Tết (07/02/2027)") }
    var stopsText by remember { mutableStateOf("Từ đường Chi họ Ngô, Nhà Bác Cả, Nhà Chú Ba") }
    var leader by remember { mutableStateOf(defaultLeader) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Lập tuyến lịch chúc Tết mới", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Tên tuyến chúc Tết *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = startTime,
                    onValueChange = { startTime = it },
                    label = { Text("Thời gian xuất phát") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = stopsText,
                    onValueChange = { stopsText = it },
                    label = { Text("Các điểm đến (ngăn cách dấu phẩy)") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = leader,
                    onValueChange = { leader = it },
                    label = { Text("Trưởng đoàn") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(title, startTime, stopsText, leader) },
                enabled = title.trim().length >= 3
            ) {
                Text("Lưu tuyến Tết")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Hủy") }
        }
    )
}

@Composable
private fun CreateSupportRequestDialog(
    onDismiss: () -> Unit,
    onConfirm: (title: String, description: String, visibility: SupportVisibility) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var visibility by remember { mutableStateOf(SupportVisibility.ALL_CLAN) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Tạo yêu cầu Vòng tròn hỗ trợ", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Tiêu đề yêu cầu *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Mô tả chi tiết") },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth()
                )
                Text(
                    text = "Phạm vi hiển thị:",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SupportVisibility.entries.forEach { option ->
                        FilterChip(
                            selected = visibility == option,
                            onClick = { visibility = option },
                            label = { Text(option.displayLabel, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(title, description, visibility) },
                enabled = title.trim().length >= 3
            ) {
                Text("Đăng yêu cầu")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Hủy") }
        }
    )
}
