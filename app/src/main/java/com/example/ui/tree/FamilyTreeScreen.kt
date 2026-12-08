package com.example.ui.tree

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountTree
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CenterFocusStrong
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FormatListBulleted
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PersonPin
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.TempleBuddhist
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material.icons.filled.ZoomOut
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.RelationType
import com.example.domain.model.Relationship
import com.example.domain.util.KinshipResolver
import com.example.domain.util.VietnameseLunarCalendar
import com.example.platform.ClanIntentHelper
import com.example.ui.senior.EditContactSocialSheet

private enum class TreeDisplayMode {
    DIAGRAM,
    GENERATION_LIST
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FamilyTreeScreen(
    members: List<Member>,
    relationships: List<Relationship>,
    activeMember: Member?,
    isSeniorMode: Boolean = false,
    hideDeceased: Boolean = false,
    selectedLineageFilter: LineageSide? = null,
    onSelectLineageFilter: (LineageSide?) -> Unit = {},
    onToggleHideDeceased: () -> Unit = {},
    onOpenAiGenealogyImport: () -> Unit = {},
    onOpenPhoneContactLinker: () -> Unit = {},
    onUpdateMemberContact: (
        memberId: String,
        phone: String,
        facebookUrl: String,
        messengerUrl: String,
        location: String,
        lineageSide: LineageSide,
        aliasesText: String
    ) -> Unit = { _, _, _, _, _, _, _ -> },
    onSelectAsActiveMember: (Member) -> Unit,
    onAskAiAboutMember: (Member) -> Unit,
    onAddMemberDirectly: (
        fullName: String,
        aliasesText: String,
        generation: Int,
        phone: String,
        location: String,
        occupation: String,
        isDeceased: Boolean,
        lunarDay: Int?,
        lunarMonth: Int?,
        relatedMemberId: String?,
        relationType: RelationType?,
        lineageSide: LineageSide,
        facebookUrl: String
    ) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var displayMode by remember { mutableStateOf(TreeDisplayMode.DIAGRAM) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedMember by remember { mutableStateOf<Member?>(null) }
    var editingMember by remember { mutableStateOf<Member?>(null) }
    var showAddDialog by remember { mutableStateOf(false) }

    val deceasedCount = remember(members) { members.count { it.isDeceased } }

    val filteredMembers = remember(members, hideDeceased, selectedLineageFilter) {
        members.filter { member ->
            (!hideDeceased || !member.isDeceased) &&
                (selectedLineageFilter == null || member.lineageSide == selectedLineageFilter)
        }
    }
    val filteredRelationships = remember(relationships, filteredMembers) {
        val idSet = filteredMembers.map { it.id }.toSet()
        relationships.filter { it.fromMemberId in idSet && it.toMemberId in idSet }
    }

    val matchedIds = remember(searchQuery, filteredMembers) {
        val query = searchQuery.trim()
        if (query.isBlank()) {
            emptySet()
        } else {
            val byKinship = KinshipResolver.findMatchingMembers(query, filteredMembers).map { it.id }
            val normQ = KinshipResolver.normalizeVietnamese(query)
            val byContactMeta = filteredMembers.filter { m ->
                val corpus = KinshipResolver.normalizeVietnamese(
                    listOf(m.fullName, m.phone, m.location, m.occupation, m.lineageSide.displayLabel)
                        .plus(m.aliases)
                        .joinToString(" ")
                )
                corpus.contains(normQ)
            }.map { it.id }
            (byKinship + byContactMeta).toSet()
        }
    }

    val graphLayout = remember(filteredMembers, filteredRelationships) {
        FamilyTreeLayoutEngine.buildLayout(filteredMembers, filteredRelationships)
    }

    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Thanh tìm kiếm & điều khiển Cây Danh Bạ gọn gàng
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 1.dp
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("tree_search_input"),
                        placeholder = {
                            Text(
                                text = stringResource(R.string.tree_search_placeholder),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                        trailingIcon = {
                            if (searchQuery.isNotBlank()) {
                                IconButton(onClick = { searchQuery = "" }) {
                                    Icon(Icons.Filled.Close, contentDescription = "Xóa tìm kiếm")
                                }
                            }
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(16.dp)
                    )

                    SingleChoiceSegmentedButtonRow(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("tree_mode_toggle")
                    ) {
                        SegmentedButton(
                            selected = displayMode == TreeDisplayMode.DIAGRAM,
                            onClick = { displayMode = TreeDisplayMode.DIAGRAM },
                            shape = SegmentedButtonDefaults.itemShape(index = 0, count = 2),
                            icon = { Icon(Icons.Filled.AccountTree, contentDescription = null, modifier = Modifier.size(18.dp)) }
                        ) {
                            Text(stringResource(R.string.tree_mode_diagram), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        SegmentedButton(
                            selected = displayMode == TreeDisplayMode.GENERATION_LIST,
                            onClick = { displayMode = TreeDisplayMode.GENERATION_LIST },
                            shape = SegmentedButtonDefaults.itemShape(index = 1, count = 2),
                            icon = { Icon(Icons.Filled.FormatListBulleted, contentDescription = null, modifier = Modifier.size(18.dp)) }
                        ) {
                            Text(stringResource(R.string.tree_mode_list), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }

                    // Hàng chip lọc Nội/Ngoại + Ẩn/Hiện người đã khuất + 2 lối tắt AI & Danh bạ máy
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val visibleCountAll = members.count { !hideDeceased || !it.isDeceased }
                        val visiblePaternal = members.count {
                            it.lineageSide == LineageSide.PATERNAL && (!hideDeceased || !it.isDeceased)
                        }
                        val visibleMaternal = members.count {
                            it.lineageSide == LineageSide.MATERNAL && (!hideDeceased || !it.isDeceased)
                        }
                        val sideOptions = listOf(
                            null to "Tất cả ($visibleCountAll)",
                            LineageSide.PATERNAL to "Bên Nội ($visiblePaternal)",
                            LineageSide.MATERNAL to "Bên Ngoại ($visibleMaternal)"
                        )
                        items(sideOptions.size) { idx ->
                            val (side, label) = sideOptions[idx]
                            FilterChip(
                                selected = selectedLineageFilter == side,
                                onClick = { onSelectLineageFilter(side) },
                                label = { Text(label) },
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .testTag("tree_filter_${side?.name?.lowercase() ?: "all"}")
                            )
                        }

                        if (deceasedCount > 0) {
                            item(key = "chip_deceased_toggle") {
                                FilterChip(
                                    selected = !hideDeceased,
                                    onClick = onToggleHideDeceased,
                                    leadingIcon = {
                                        Icon(
                                            imageVector = if (hideDeceased) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    },
                                    label = {
                                        Text(
                                            if (hideDeceased) "Đang ẩn $deceasedCount người đã khuất"
                                            else "Đang hiện người đã khuất"
                                        )
                                    },
                                    modifier = Modifier
                                        .heightIn(min = 48.dp)
                                        .testTag("tree_deceased_toggle_chip")
                                )
                            }
                        }

                        item(key = "chip_ai_import") {
                            FilterChip(
                                selected = false,
                                onClick = onOpenAiGenealogyImport,
                                leadingIcon = {
                                    Icon(
                                        imageVector = Icons.Filled.AutoAwesome,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                label = { Text("AI nhập nhanh") },
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .testTag("tree_open_ai_import_chip")
                            )
                        }

                        item(key = "chip_phone_linker") {
                            FilterChip(
                                selected = false,
                                onClick = onOpenPhoneContactLinker,
                                leadingIcon = {
                                    Icon(
                                        imageVector = Icons.Filled.Contacts,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.secondary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                label = { Text("Từ danh bạ máy") },
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .testTag("tree_open_phone_contacts_chip")
                            )
                        }
                    }

                    // Kết quả khớp nhanh khi tìm kiếm (chạm để gọi hoặc xem chi tiết ngay)
                    if (searchQuery.isNotBlank()) {
                        val matchingMembers = filteredMembers.filter { it.id in matchedIds }
                        if (matchingMembers.isEmpty()) {
                            Text(
                                text = "Không tìm thấy người thân khớp \"$searchQuery\".",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        } else {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                items(matchingMembers, key = { it.id }) { m ->
                                    FilterChip(
                                        selected = true,
                                        onClick = { selectedMember = m },
                                        label = {
                                            Text(
                                                if (m.phone.isNotBlank()) "${m.fullName} • ${m.phone}"
                                                else "${m.fullName} (Đời ${m.generation})"
                                            )
                                        },
                                        modifier = Modifier.heightIn(min = 48.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            if (filteredMembers.isEmpty()) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                        shape = RoundedCornerShape(18.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = "Chưa có thành viên nào khớp bộ lọc hiện tại.",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            if (hideDeceased && deceasedCount > 0) {
                                Button(
                                    onClick = onToggleHideDeceased,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 50.dp)
                                ) {
                                    Text("Hiện cả $deceasedCount người đã khuất")
                                }
                            }
                            if (selectedLineageFilter != null) {
                                OutlinedButton(
                                    onClick = { onSelectLineageFilter(null) },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 48.dp)
                                ) {
                                    Text("Xem tất cả Bên Nội & Bên Ngoại")
                                }
                            }
                        }
                    }
                }
            } else {
                when (displayMode) {
                    TreeDisplayMode.DIAGRAM -> {
                        InteractiveFamilyTreeCanvas(
                            layout = graphLayout,
                            activeMemberId = activeMember?.id,
                            highlightedIds = matchedIds,
                            onNodeClicked = { selectedMember = it },
                            onQuickCall = { target ->
                                if (target.phone.isNotBlank()) {
                                    ClanIntentHelper.dialPhone(context, target.phone)
                                } else {
                                    selectedMember = target
                                }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth()
                        )
                    }

                    TreeDisplayMode.GENERATION_LIST -> {
                        GenerationalMemberList(
                            members = filteredMembers,
                            allMembers = members,
                            relationships = relationships,
                            activeMember = activeMember,
                            isSeniorMode = isSeniorMode,
                            highlightedIds = matchedIds,
                            onOpenAiGenealogyImport = onOpenAiGenealogyImport,
                            onOpenPhoneContactLinker = onOpenPhoneContactLinker,
                            onMemberClicked = { selectedMember = it },
                            onEditContact = { editingMember = it },
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth()
                        )
                    }
                }
            }
        }

        // Nút thêm thành viên mới trực tiếp (không cần chat)
        ExtendedFloatingActionButton(
            onClick = { showAddDialog = true },
            icon = { Icon(Icons.Filled.Add, contentDescription = null) },
            text = { Text(stringResource(R.string.tree_add_member)) },
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
            elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 4.dp),
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(16.dp)
                .testTag("tree_add_member_fab")
        )
    }

    // Sheet chi tiết & liên lạc đa nền tảng khi chạm vào 1 thành viên trên sơ đồ cây
    selectedMember?.let { member ->
        val freshMember = members.firstOrNull { it.id == member.id } ?: member
        MemberTreeDetailSheet(
            member = freshMember,
            allMembers = members,
            relationships = relationships,
            activeMember = activeMember,
            onEditContact = {
                selectedMember = null
                editingMember = freshMember
            },
            onSetAsActiveMember = {
                onSelectAsActiveMember(freshMember)
                selectedMember = null
            },
            onAskAi = {
                selectedMember = null
                onAskAiAboutMember(freshMember)
            },
            onDismiss = { selectedMember = null }
        )
    }

    editingMember?.let { target ->
        EditContactSocialSheet(
            member = target,
            onSave = { phone, fb, msg, loc, side, aliases ->
                onUpdateMemberContact(target.id, phone, fb, msg, loc, side, aliases)
                editingMember = null
            },
            onDismiss = { editingMember = null }
        )
    }

    if (showAddDialog) {
        AddMemberVisualDialog(
            existingMembers = members,
            onDismiss = { showAddDialog = false },
            onConfirmAdd = { fullName, aliases, gen, phone, loc, occ, deceased, lDay, lMonth, relMemberId, relType, lineageSide, fbUrl ->
                onAddMemberDirectly(fullName, aliases, gen, phone, loc, occ, deceased, lDay, lMonth, relMemberId, relType, lineageSide, fbUrl)
                showAddDialog = false
            }
        )
    }
}

@Composable
private fun InteractiveFamilyTreeCanvas(
    layout: FamilyTreeGraphLayout,
    activeMemberId: String?,
    highlightedIds: Set<String>,
    onNodeClicked: (Member) -> Unit,
    onQuickCall: (Member) -> Unit,
    modifier: Modifier = Modifier
) {
    var scale by remember { mutableFloatStateOf(0.82f) }
    var offsetX by remember { mutableFloatStateOf(-40f) }
    var offsetY by remember { mutableFloatStateOf(8f) }

    val lineColor = MaterialTheme.colorScheme.secondary.copy(alpha = 0.85f)
    val spouseColor = MaterialTheme.colorScheme.primary
    val bandLineColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.65f)
    val dotColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)

    Box(
        modifier = modifier
            .clipToBounds()
            .background(MaterialTheme.colorScheme.background)
            .pointerInput(Unit) {
                detectTransformGestures { _, pan, zoom, _ ->
                    val nextScale = (scale * zoom).coerceIn(0.50f, 1.75f)
                    scale = nextScale
                    offsetX = (offsetX + pan.x).coerceIn(-2200f, 800f)
                    offsetY = (offsetY + pan.y).coerceIn(-2200f, 600f)
                }
            }
            .testTag("family_tree_canvas_viewport")
    ) {
        // Bề mặt sơ đồ có thể phóng to / thu nhỏ / kéo trượt
        Box(
            modifier = Modifier
                .size(width = layout.canvasWidthDp.dp, height = layout.canvasHeightDp.dp)
                .graphicsLayer {
                    transformOrigin = TransformOrigin(0f, 0f)
                    scaleX = scale
                    scaleY = scale
                    translationX = offsetX
                    translationY = offsetY
                }
        ) {
            // Lớp Canvas vẽ lưới giấy dó, đường chia thế hệ, dây nối vợ chồng & nhánh cha-con
            Canvas(modifier = Modifier.fillMaxSize()) {
                val dotStep = 28.dp.toPx()
                var gx = dotStep
                while (gx < size.width) {
                    var gy = dotStep
                    while (gy < size.height) {
                        drawCircle(color = dotColor, radius = 1.3.dp.toPx(), center = Offset(gx, gy))
                        gy += dotStep
                    }
                    gx += dotStep
                }

                // Đường kẻ ngang phân tầng thế hệ
                layout.generationBands.forEach { band ->
                    val yPx = (band.yDp - 20f).dp.toPx().coerceAtLeast(8f)
                    drawLine(
                        color = bandLineColor,
                        start = Offset(16.dp.toPx(), yPx),
                        end = Offset(size.width - 16.dp.toPx(), yPx),
                        strokeWidth = 1.dp.toPx()
                    )
                }

                // Đường nối nhánh cha/mẹ -> con (nét vuông góc cổ điển)
                layout.parentChildLinks.forEach { link ->
                    val startX = link.parentAnchorXDp.dp.toPx()
                    val startY = link.parentAnchorYDp.dp.toPx()
                    val endX = link.childTopXDp.dp.toPx()
                    val endY = link.childTopYDp.dp.toPx()
                    val midY = (startY + endY) / 2f

                    val path = Path().apply {
                        moveTo(startX, startY)
                        lineTo(startX, midY)
                        lineTo(endX, midY)
                        lineTo(endX, endY)
                    }
                    drawPath(
                        path = path,
                        color = lineColor,
                        style = Stroke(
                            width = 2.4.dp.toPx(),
                            cap = StrokeCap.Round,
                            join = StrokeJoin.Round
                        )
                    )
                    // Chấm tròn nhỏ tại đầu nối vào con
                    drawCircle(
                        color = lineColor,
                        radius = 3.5.dp.toPx(),
                        center = Offset(endX, endY)
                    )
                }

                // Đường nối ngang cặp vợ chồng + dấu tròn đỏ son ở giữa
                layout.spouseLinks.forEach { link ->
                    val startX = link.startXDp.dp.toPx()
                    val endX = link.endXDp.dp.toPx()
                    val y = link.yDp.dp.toPx()
                    drawLine(
                        color = spouseColor,
                        start = Offset(startX, y),
                        end = Offset(endX, y),
                        strokeWidth = 2.8.dp.toPx(),
                        cap = StrokeCap.Round
                    )
                    drawCircle(
                        color = spouseColor,
                        radius = 4.5.dp.toPx(),
                        center = Offset((startX + endX) / 2f, y)
                    )
                }
            }

            // Nhãn Đời 1, Đời 2, ... dọc lề trái
            layout.generationBands.forEach { band ->
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.secondary.copy(alpha = 0.6f)),
                    modifier = Modifier.offset(x = 10.dp, y = (band.yDp + 34f).dp)
                ) {
                    Text(
                        text = "Đời ${band.generation}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                    )
                }
            }

            // Các thẻ thành viên trên sơ đồ cây
            layout.nodes.forEach { node ->
                val member = node.member
                val isSelf = member.id == activeMemberId
                val isHighlighted = member.id in highlightedIds

                TreeMemberNodeCard(
                    member = member,
                    isSelf = isSelf,
                    isHighlighted = isHighlighted,
                    onClick = { onNodeClicked(member) },
                    onQuickCall = { onQuickCall(member) },
                    modifier = Modifier
                        .offset(x = node.xDp.dp, y = node.yDp.dp)
                        .size(width = node.widthDp.dp, height = node.heightDp.dp)
                        .testTag("tree_node_${member.id}")
                )
            }
        }

        // Gợi ý kéo thả nhỏ gọn phía trên
        Surface(
            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
            shape = RoundedCornerShape(12.dp),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(10.dp)
        ) {
            Text(
                text = "Chạm thẻ để Gọi / Zalo / Facebook",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
            )
        }

        // Bộ nút Phóng to / Thu nhỏ / Đặt lại (>= 48dp cho người lớn tuổi)
        Surface(
            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            shadowElevation = 3.dp,
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(
                    onClick = { scale = (scale - 0.18f).coerceAtLeast(0.50f) },
                    modifier = Modifier
                        .size(48.dp)
                        .testTag("tree_zoom_out_btn")
                ) {
                    Icon(
                        Icons.Filled.ZoomOut,
                        contentDescription = stringResource(R.string.tree_zoom_out_desc),
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
                IconButton(
                    onClick = {
                        scale = 0.82f
                        offsetX = -40f
                        offsetY = 8f
                    },
                    modifier = Modifier
                        .size(48.dp)
                        .testTag("tree_reset_view_btn")
                ) {
                    Icon(
                        Icons.Filled.CenterFocusStrong,
                        contentDescription = stringResource(R.string.tree_reset_view_desc),
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
                IconButton(
                    onClick = { scale = (scale + 0.18f).coerceAtMost(1.75f) },
                    modifier = Modifier
                        .size(48.dp)
                        .testTag("tree_zoom_in_btn")
                ) {
                    Icon(
                        Icons.Filled.ZoomIn,
                        contentDescription = stringResource(R.string.tree_zoom_in_desc),
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
    }
}

@Composable
private fun TreeMemberNodeCard(
    member: Member,
    isSelf: Boolean,
    isHighlighted: Boolean,
    onClick: () -> Unit,
    onQuickCall: () -> Unit,
    modifier: Modifier = Modifier
) {
    val isMaternal = member.lineageSide == LineageSide.MATERNAL
    val borderColor = when {
        isHighlighted -> MaterialTheme.colorScheme.tertiary
        isSelf -> MaterialTheme.colorScheme.primary
        member.isDeceased -> MaterialTheme.colorScheme.secondary
        isMaternal -> MaterialTheme.colorScheme.tertiary.copy(alpha = 0.8f)
        else -> MaterialTheme.colorScheme.outline
    }
    val containerColor = when {
        isHighlighted -> MaterialTheme.colorScheme.tertiaryContainer
        isSelf -> MaterialTheme.colorScheme.primaryContainer
        member.isDeceased -> MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.45f)
        else -> MaterialTheme.colorScheme.surface
    }

    Card(
        onClick = onClick,
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = containerColor),
        border = BorderStroke(if (isSelf || isHighlighted) 2.2.dp else 1.2.dp, borderColor),
        elevation = CardDefaults.cardElevation(defaultElevation = if (isHighlighted || isSelf) 5.dp else 2.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(10.dp),
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(
                            when {
                                member.isDeceased -> MaterialTheme.colorScheme.secondary
                                isMaternal -> MaterialTheme.colorScheme.tertiary
                                else -> MaterialTheme.colorScheme.primary
                            }
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (member.isDeceased) Icons.Filled.TempleBuddhist else Icons.Filled.Person,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.size(17.dp)
                    )
                }
                Spacer(modifier = Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = member.fullName,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    val subtitle = member.aliases.firstOrNull() ?: member.lineageSide.shortLabel
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        color = if (isMaternal) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val bottomTag = when {
                    member.isDeceased && member.memorialInfo != null ->
                        "Giỗ ${member.memorialInfo.lunarDay}/${member.memorialInfo.lunarMonth} ÂL"
                    isSelf -> "Đang xem (Bạn)"
                    member.phone.isNotBlank() -> member.phone
                    member.occupation.isNotBlank() -> member.occupation
                    else -> member.location
                }
                Text(
                    text = bottomTag,
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f)
                )
                if (!member.isDeceased && member.phone.isNotBlank()) {
                    Surface(
                        onClick = onQuickCall,
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.primaryContainer,
                        modifier = Modifier
                            .size(28.dp)
                            .testTag("tree_node_call_${member.id}")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Filled.Call,
                                contentDescription = "Gọi nhanh ${member.fullName}",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(15.dp)
                            )
                        }
                    }
                } else if (member.isMentorAvailable) {
                    Icon(
                        imageVector = Icons.Filled.Star,
                        contentDescription = "Mentor chi họ",
                        tint = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun GenerationalMemberList(
    members: List<Member>,
    allMembers: List<Member>,
    relationships: List<Relationship>,
    activeMember: Member?,
    isSeniorMode: Boolean,
    highlightedIds: Set<String>,
    onOpenAiGenealogyImport: () -> Unit,
    onOpenPhoneContactLinker: () -> Unit,
    onMemberClicked: (Member) -> Unit,
    onEditContact: (Member) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val grouped = remember(members) {
        members.groupBy { it.generation }.toSortedMap()
    }
    val btnHeight = if (isSeniorMode) 52.dp else 48.dp

    LazyColumn(
        modifier = modifier.testTag("tree_generation_list"),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // 2 thẻ thao tác nhanh 1 cột dễ bấm trong chế độ Danh bạ theo từng đời
        item(key = "gen_quick_actions") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Surface(
                    onClick = onOpenAiGenealogyImport,
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .testTag("tree_list_open_ai_btn")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Filled.AutoAwesome,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onPrimary,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Cập nhật gia phả bằng AI",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onPrimary,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Nhập văn bản tự do, AI tự tách để lưu nhiều người cùng lúc",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f)
                            )
                        }
                    }
                }

                Surface(
                    onClick = onOpenPhoneContactLinker,
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.secondary),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .testTag("tree_list_open_phonebook_btn")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Contacts,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSecondaryContainer,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Lấy từ danh bạ máy nối vào cây",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onSecondaryContainer,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Đọc danh bạ điện thoại rồi gắn quan hệ Bên Nội / Bên Ngoại",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.85f)
                            )
                        }
                    }
                }
            }
        }

        grouped.forEach { (gen, genMembers) ->
            item(key = "gen_header_$gen") {
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.padding(top = 4.dp)
                ) {
                    Text(
                        text = "Đời thứ $gen (${genMembers.size} người)",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                }
            }

            items(genMembers, key = { it.id }) { member ->
                val resolved = remember(member, activeMember, allMembers, relationships) {
                    KinshipResolver.resolveRelation(activeMember, member, allMembers, relationships)
                }
                val isHighlighted = member.id in highlightedIds
                val hasMessenger = member.messengerUrl.isNotBlank() || member.facebookUrl.isNotBlank()
                val hasFacebook = member.facebookUrl.isNotBlank()

                Card(
                    onClick = { onMemberClicked(member) },
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = if (isHighlighted) {
                            MaterialTheme.colorScheme.tertiaryContainer
                        } else {
                            MaterialTheme.colorScheme.surface
                        }
                    ),
                    border = BorderStroke(
                        width = if (isHighlighted || member.id == activeMember?.id) 1.8.dp else 1.2.dp,
                        color = when {
                            member.isDeceased -> MaterialTheme.colorScheme.secondary
                            member.lineageSide == LineageSide.MATERNAL -> MaterialTheme.colorScheme.tertiary.copy(alpha = 0.7f)
                            else -> MaterialTheme.colorScheme.outline
                        }
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("gen_list_item_${member.id}")
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(50.dp)
                                    .clip(CircleShape)
                                    .background(
                                        when {
                                            member.isDeceased -> MaterialTheme.colorScheme.secondaryContainer
                                            member.lineageSide == LineageSide.MATERNAL -> MaterialTheme.colorScheme.tertiaryContainer
                                            else -> MaterialTheme.colorScheme.primaryContainer
                                        }
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = if (member.isDeceased) Icons.Filled.TempleBuddhist else Icons.Filled.Person,
                                    contentDescription = null,
                                    tint = if (member.lineageSide == LineageSide.MATERNAL) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(26.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = member.fullName,
                                    style = MaterialTheme.typography.titleLarge,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "${member.lineageSide.displayLabel} • ${resolved.suggestedAddressing}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (member.lineageSide == LineageSide.MATERNAL) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary
                                )
                                if (member.aliases.isNotEmpty()) {
                                    Text(
                                        text = "Thường gọi: ${member.aliases.joinToString(", ")}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                val meta = if (member.isDeceased && member.memorialInfo != null) {
                                    "Giỗ ${member.memorialInfo.lunarDay}/${member.memorialInfo.lunarMonth} Âm lịch • ${member.location}"
                                } else {
                                    listOf(member.phone, member.location).filter { it.isNotBlank() }.joinToString(" • ")
                                }
                                if (meta.isNotBlank()) {
                                    Text(
                                        text = meta,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }

                        // Các nút liên lạc 1 cột trực tiếp ngay trên danh bạ cây gia phả
                        if (!member.isDeceased) {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (member.phone.isNotBlank()) {
                                    Button(
                                        onClick = { ClanIntentHelper.dialPhone(context, member.phone) },
                                        shape = RoundedCornerShape(14.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = btnHeight)
                                            .testTag("tree_list_call_${member.id}")
                                    ) {
                                        Icon(Icons.Filled.Call, contentDescription = null, modifier = Modifier.size(20.dp))
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Gọi điện ngay (${member.phone})")
                                    }
                                }
                                if (member.zaloLink.isNotBlank() || member.phone.isNotBlank()) {
                                    OutlinedButton(
                                        onClick = { ClanIntentHelper.openZalo(context, member.zaloLink, member.phone) },
                                        shape = RoundedCornerShape(14.dp),
                                        border = BorderStroke(1.4.dp, MaterialTheme.colorScheme.primary),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = btnHeight)
                                            .testTag("tree_list_zalo_${member.id}")
                                    ) {
                                        Icon(Icons.Filled.Forum, contentDescription = null, modifier = Modifier.size(20.dp))
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Nhắn / Gọi Zalo")
                                    }
                                }
                                if (hasMessenger) {
                                    OutlinedButton(
                                        onClick = {
                                            ClanIntentHelper.openMessenger(
                                                context = context,
                                                messengerUrl = member.messengerUrl,
                                                fallbackFacebookUrl = member.facebookUrl
                                            )
                                        },
                                        shape = RoundedCornerShape(14.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = btnHeight)
                                            .testTag("tree_list_messenger_${member.id}")
                                    ) {
                                        Icon(Icons.Filled.ChatBubbleOutline, contentDescription = null, modifier = Modifier.size(20.dp))
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Nhắn Messenger")
                                    }
                                }
                                if (hasFacebook) {
                                    OutlinedButton(
                                        onClick = { ClanIntentHelper.openFacebook(context, member.facebookUrl) },
                                        shape = RoundedCornerShape(14.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(min = btnHeight)
                                            .testTag("tree_list_facebook_${member.id}")
                                    ) {
                                        Icon(Icons.Filled.Public, contentDescription = null, modifier = Modifier.size(20.dp))
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Xem trang Facebook")
                                    }
                                }
                                OutlinedButton(
                                    onClick = { onEditContact(member) },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 48.dp)
                                        .testTag("tree_list_edit_${member.id}")
                                ) {
                                    Icon(Icons.Filled.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Sửa SĐT / Zalo / Facebook / Nhánh")
                                }
                            }
                        } else if (member.memorialInfo?.graveLat != null && member.memorialInfo.graveLng != null) {
                            Button(
                                onClick = {
                                    ClanIntentHelper.openGoogleMaps(
                                        context = context,
                                        lat = member.memorialInfo.graveLat,
                                        lng = member.memorialInfo.graveLng,
                                        label = "Phần mộ ${member.fullName}"
                                    )
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = btnHeight)
                            ) {
                                Icon(Icons.Filled.LocationOn, contentDescription = null, modifier = Modifier.size(20.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Chỉ đường tới phần mộ")
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MemberTreeDetailSheet(
    member: Member,
    allMembers: List<Member>,
    relationships: List<Relationship>,
    activeMember: Member?,
    onEditContact: () -> Unit,
    onSetAsActiveMember: () -> Unit,
    onAskAi: () -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val resolved = remember(member, activeMember, allMembers, relationships) {
        KinshipResolver.resolveRelation(activeMember, member, allMembers, relationships)
    }
    val memorialSolar = remember(member) {
        member.memorialInfo?.let { info ->
            VietnameseLunarCalendar.nextMemorialOccurrence(
                lunarDay = info.lunarDay,
                lunarMonth = info.lunarMonth,
                isLeapMonth = info.isLeapMonth
            )
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 20.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .clip(CircleShape)
                        .background(
                            if (member.isDeceased) MaterialTheme.colorScheme.secondaryContainer
                            else MaterialTheme.colorScheme.primaryContainer
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (member.isDeceased) Icons.Filled.TempleBuddhist else Icons.Filled.Person,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(30.dp)
                    )
                }
                Spacer(modifier = Modifier.width(14.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = member.fullName,
                        style = MaterialTheme.typography.headlineSmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "${member.lineageSide.displayLabel} • Đời thứ ${member.generation}" +
                            (if (member.aliases.isNotEmpty()) " • ${member.aliases.joinToString(", ")}" else ""),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer,
                shape = MaterialTheme.shapes.small,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(
                        text = resolved.suggestedAddressing,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSecondaryContainer
                    )
                    Text(
                        text = resolved.relationSummary,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.85f)
                    )
                }
            }

            if (member.isDeceased && member.memorialInfo != null && memorialSolar != null) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                    shape = MaterialTheme.shapes.small,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "Ngày giỗ Âm lịch: ${member.memorialInfo.lunarDay}/${member.memorialInfo.lunarMonth} ÂL",
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "Quy đổi Dương lịch gần nhất: ${memorialSolar.solarDate.formatVietnamese()} (còn ${memorialSolar.daysRemaining} ngày)",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        if (member.memorialInfo.biography.isNotBlank()) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = member.memorialInfo.biography,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            } else {
                if (member.occupation.isNotBlank()) {
                    Text("Nghề nghiệp: ${member.occupation}", style = MaterialTheme.typography.bodyLarge)
                }
                if (member.location.isNotBlank()) {
                    Text("Nơi ở: ${member.location}", style = MaterialTheme.typography.bodyLarge)
                }
                if (member.phone.isNotBlank()) {
                    Text("Điện thoại: ${member.phone}", style = MaterialTheme.typography.bodyLarge)
                }
            }

            // Các nút liên lạc 1 chạm (1 cột rõ ràng: Gọi điện, Zalo, Messenger, Facebook)
            if (!member.isDeceased) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (member.phone.isNotBlank()) {
                        Button(
                            onClick = { ClanIntentHelper.dialPhone(context, member.phone) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp)
                        ) {
                            Icon(Icons.Filled.Call, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("${stringResource(R.string.action_call_phone)} (${member.phone})")
                        }
                    }
                    if (member.zaloLink.isNotBlank() || member.phone.isNotBlank()) {
                        OutlinedButton(
                            onClick = { ClanIntentHelper.openZalo(context, member.zaloLink, member.phone) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                        ) {
                            Icon(Icons.Filled.Forum, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(stringResource(R.string.action_message_zalo))
                        }
                    }
                    if (member.messengerUrl.isNotBlank() || member.facebookUrl.isNotBlank()) {
                        OutlinedButton(
                            onClick = {
                                ClanIntentHelper.openMessenger(
                                    context = context,
                                    messengerUrl = member.messengerUrl,
                                    fallbackFacebookUrl = member.facebookUrl
                                )
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                        ) {
                            Icon(Icons.Filled.ChatBubbleOutline, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(stringResource(R.string.action_message_messenger))
                        }
                    }
                    if (member.facebookUrl.isNotBlank()) {
                        OutlinedButton(
                            onClick = { ClanIntentHelper.openFacebook(context, member.facebookUrl) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                        ) {
                            Icon(Icons.Filled.Public, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(stringResource(R.string.action_open_facebook))
                        }
                    }
                    OutlinedButton(
                        onClick = onEditContact,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .testTag("tree_sheet_edit_contact")
                    ) {
                        Icon(Icons.Filled.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Sửa SĐT / Zalo / Facebook / Nhánh")
                    }
                }
            }

            if (member.isDeceased && member.memorialInfo?.graveLat != null && member.memorialInfo.graveLng != null) {
                Button(
                    onClick = {
                        ClanIntentHelper.openGoogleMaps(
                            context,
                            member.memorialInfo.graveLat,
                            member.memorialInfo.graveLng,
                            "Phần mộ ${member.fullName}"
                        )
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                ) {
                    Icon(Icons.Filled.LocationOn, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(stringResource(R.string.action_google_maps))
                }
            }

            if (!member.isDeceased && member.id != activeMember?.id) {
                OutlinedButton(
                    onClick = onSetAsActiveMember,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                ) {
                    Icon(Icons.Filled.PersonPin, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Đặt làm tôi (tính lại vai vế theo người này)")
                }
            }

            OutlinedButton(
                onClick = onAskAi,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
            ) {
                Icon(Icons.Filled.ChatBubbleOutline, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(stringResource(R.string.tree_ask_ai_about))
            }

            Spacer(modifier = Modifier.height(10.dp))
        }
    }
}

@Composable
private fun AddMemberVisualDialog(
    existingMembers: List<Member>,
    onDismiss: () -> Unit,
    onConfirmAdd: (
        fullName: String,
        aliasesText: String,
        generation: Int,
        phone: String,
        location: String,
        occupation: String,
        isDeceased: Boolean,
        lunarDay: Int?,
        lunarMonth: Int?,
        relatedMemberId: String?,
        relationType: RelationType?,
        lineageSide: LineageSide,
        facebookUrl: String
    ) -> Unit
) {
    var fullName by remember { mutableStateOf("") }
    var aliases by remember { mutableStateOf("") }
    var generationText by remember { mutableStateOf("5") }
    var phone by remember { mutableStateOf("") }
    var facebookUrl by remember { mutableStateOf("") }
    var lineageSide by remember { mutableStateOf(LineageSide.PATERNAL) }
    var location by remember { mutableStateOf("Nghệ An") }
    var occupation by remember { mutableStateOf("") }
    var isDeceased by remember { mutableStateOf(false) }
    var lunarDayText by remember { mutableStateOf("15") }
    var lunarMonthText by remember { mutableStateOf("7") }
    var selectedParentId by remember { mutableStateOf<String?>(existingMembers.firstOrNull { !it.isDeceased }?.id) }
    var selectedRelation by remember { mutableStateOf(RelationType.FATHER) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "Thêm thành viên vào Sơ đồ cây",
                style = MaterialTheme.typography.titleLarge
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = fullName,
                    onValueChange = { fullName = it },
                    label = { Text("Họ và tên *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = aliases,
                    onValueChange = { aliases = it },
                    label = { Text("Tên thường gọi / Biệt danh (cách nhau dấu phẩy)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = generationText,
                        onValueChange = { generationText = it.filter(Char::isDigit) },
                        label = { Text("Đời thứ") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.weight(0.4f)
                    )
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Số điện thoại") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true,
                        modifier = Modifier.weight(0.6f)
                    )
                }
                OutlinedTextField(
                    value = facebookUrl,
                    onValueChange = { facebookUrl = it },
                    label = { Text("Facebook (tuỳ chọn, ví dụ: fb.com/ten)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Text(
                    text = "Nhánh gia đình (Bên Nội / Bên Ngoại):",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary
                )
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    LineageSide.entries.forEach { side ->
                        FilterChip(
                            selected = lineageSide == side,
                            onClick = { lineageSide = side },
                            label = { Text(side.displayLabel) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
                OutlinedTextField(
                    value = occupation,
                    onValueChange = { occupation = it },
                    label = { Text("Nghề nghiệp") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = location,
                    onValueChange = { location = it },
                    label = { Text("Nơi sinh sống / Quê quán") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Người đã khuất (nhập ngày giỗ Âm lịch)", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = isDeceased, onCheckedChange = { isDeceased = it })
                }

                if (isDeceased) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = lunarDayText,
                            onValueChange = { lunarDayText = it.filter(Char::isDigit) },
                            label = { Text("Ngày ÂL") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = lunarMonthText,
                            onValueChange = { lunarMonthText = it.filter(Char::isDigit) },
                            label = { Text("Tháng ÂL") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                Text(
                    text = "Gắn nhánh quan hệ trên sơ đồ:",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        RelationType.FATHER to "Con của Cha",
                        RelationType.MOTHER to "Con của Mẹ",
                        RelationType.SPOUSE to "Vợ / Chồng"
                    ).forEach { (type, label) ->
                        FilterChip(
                            selected = selectedRelation == type,
                            onClick = { selectedRelation = type },
                            label = { Text(label, style = MaterialTheme.typography.labelSmall) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer
                            )
                        )
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(existingMembers, key = { it.id }) { candidate ->
                        FilterChip(
                            selected = selectedParentId == candidate.id,
                            onClick = {
                                selectedParentId = if (selectedParentId == candidate.id) null else candidate.id
                            },
                            label = { Text("${candidate.fullName} (Đ${candidate.generation})") }
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onConfirmAdd(
                        fullName,
                        aliases,
                        generationText.toIntOrNull() ?: 5,
                        phone,
                        location,
                        occupation,
                        isDeceased,
                        lunarDayText.toIntOrNull(),
                        lunarMonthText.toIntOrNull(),
                        selectedParentId,
                        if (selectedParentId != null) selectedRelation else null,
                        lineageSide,
                        facebookUrl
                    )
                },
                enabled = fullName.trim().length >= 2
            ) {
                Text("Lưu vào gia phả")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Hủy")
            }
        }
    )
}
