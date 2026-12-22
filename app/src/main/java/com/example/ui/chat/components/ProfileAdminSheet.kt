package com.example.ui.chat.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.FormatSize
import androidx.compose.material.icons.filled.GroupAdd
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material.icons.filled.VolunteerActivism
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.ai.ExternalAiConfig
import com.example.data.auth.ClanAuthState
import com.example.domain.model.AppUiMode
import com.example.domain.model.Member

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileAdminSheet(
    activeMember: Member?,
    allMembers: List<Member>,
    uiMode: AppUiMode = AppUiMode.SENIOR,
    hideDeceasedInContacts: Boolean = true,
    largeTextMode: Boolean,
    isAdminOrElder: Boolean,
    knowledgeCount: Int,
    authState: ClanAuthState = ClanAuthState(),
    isCloudGeminiConnected: Boolean = false,
    externalAiConfig: ExternalAiConfig = ExternalAiConfig.DEFAULT,
    onSelectUiMode: (AppUiMode) -> Unit = {},
    onToggleHideDeceased: () -> Unit = {},
    onOpenAiGenealogyImport: () -> Unit = {},
    onOpenPhoneContactLinker: () -> Unit = {},
    onOpenAiProviderSettings: () -> Unit = {},
    onSelectActiveMember: (Member) -> Unit,
    onToggleLargeText: () -> Unit,
    onToggleAdminOrElder: () -> Unit,
    onGoogleSignIn: () -> Unit = {},
    onEmailSignIn: (String, String) -> Unit = { _, _ -> },
    onEmailRegister: (String, String, String) -> Unit = { _, _, _ -> },
    onSignOut: () -> Unit = {},
    onSyncCloudSeed: () -> Unit = {},
    onQuickPromptAndClose: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val livingMembers = allMembers.filter { !it.isDeceased }
    var showEmailForm by remember { mutableStateOf(false) }
    var emailInput by remember { mutableStateOf("") }
    var passwordInput by remember { mutableStateOf("") }
    var nameInput by remember { mutableStateOf("") }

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
                .padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                text = stringResource(R.string.sheet_profile_title),
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.primary
            )

            // Chọn 1 trong 2 phiên bản giao diện (Người Cao Tuổi ưu tiên mặc định / Đầy đủ)
            Text(
                text = "Phiên bản giao diện ứng dụng",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val modeOptions = listOf(
                    Triple(
                        AppUiMode.SENIOR,
                        "Phiên bản Người Cao Tuổi (Khuyên dùng)",
                        "Thiết kế 1 cột, chữ to dễ đọc, tập trung Danh bạ hằng ngày, Ngày giỗ & Cập nhật AI đơn giản."
                    ),
                    Triple(
                        AppUiMode.STANDARD,
                        "Phiên bản Đầy đủ (Con cháu / Quản trị)",
                        "Đầy đủ Chat Trợ lý AI, Sơ đồ cây gia phả, Lịch chúc Tết, Mentor, Vòng tròn hỗ trợ & Lịch sử."
                    )
                )
                modeOptions.forEach { (mode, title, desc) ->
                    val selected = uiMode == mode
                    Surface(
                        onClick = { onSelectUiMode(mode) },
                        shape = RoundedCornerShape(14.dp),
                        color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                        border = BorderStroke(
                            width = if (selected) 1.8.dp else 1.dp,
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 58.dp)
                            .testTag("select_ui_mode_${mode.name.lowercase()}")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = title,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = desc,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            if (selected) {
                                Spacer(modifier = Modifier.width(8.dp))
                                Icon(
                                    imageVector = Icons.Filled.CheckCircle,
                                    contentDescription = "Đang chọn",
                                    tint = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                }
            }

            // Tùy chọn danh bạ hằng ngày, trợ năng & quyền quản trị
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .clickable { onToggleHideDeceased() }
                            .testTag("toggle_hide_deceased_row"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Ẩn người đã khuất trong danh bạ hằng ngày",
                                style = MaterialTheme.typography.titleSmall
                            )
                            Text(
                                text = "Bật để danh bạ chỉ hiện người thân liên lạc hằng ngày (vẫn xem đủ ở mục Ngày giỗ & Cây gia phả).",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        Switch(
                            checked = hideDeceasedInContacts,
                            onCheckedChange = { onToggleHideDeceased() },
                            modifier = Modifier.testTag("switch_hide_deceased")
                        )
                    }

                    HorizontalDivider(
                        modifier = Modifier.padding(vertical = 8.dp),
                        color = MaterialTheme.colorScheme.outlineVariant
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable { onToggleLargeText() }
                            .testTag("toggle_large_text_row"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.FormatSize,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column {
                                Text(
                                    text = stringResource(R.string.sheet_elder_text_toggle),
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Text(
                                    text = "Tăng kích thước chữ toàn ứng dụng (+18%)",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Switch(
                            checked = largeTextMode || uiMode == AppUiMode.SENIOR,
                            onCheckedChange = { onToggleLargeText() },
                            modifier = Modifier.testTag("switch_large_text")
                        )
                    }

                    HorizontalDivider(
                        modifier = Modifier.padding(vertical = 8.dp),
                        color = MaterialTheme.colorScheme.outlineVariant
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable { onToggleAdminOrElder() }
                            .testTag("toggle_admin_mode_row"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.AdminPanelSettings,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.secondary
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column {
                                Text(
                                    text = stringResource(R.string.sheet_admin_mode_toggle),
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Text(
                                    text = "Xem mục riêng tư Bô lão & duyệt ghi gia phả",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Switch(
                            checked = isAdminOrElder,
                            onCheckedChange = { onToggleAdminOrElder() },
                            modifier = Modifier.testTag("switch_admin_mode")
                        )
                    }
                }
            }

            // Lối tắt đóng góp gia phả nhanh
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = {
                        onDismiss()
                        onOpenAiGenealogyImport()
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 50.dp)
                        .testTag("sheet_open_ai_genealogy_btn")
                ) {
                    Text("Cập nhật gia phả bằng văn bản (AI)")
                }
                OutlinedButton(
                    onClick = {
                        onDismiss()
                        onOpenPhoneContactLinker()
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 50.dp)
                        .testTag("sheet_open_phone_contacts_btn")
                ) {
                    Text("Đọc danh bạ điện thoại nối vào cây")
                }

                // Cấu hình Model AI & API Key ngoài (OpenAI, Gemini Key, Claude, OpenRouter, Groq, DeepSeek, OpenAI-Compatible)
                Surface(
                    color = if (externalAiConfig.isExternalActive) {
                        MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.72f)
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
                    },
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(
                        1.dp,
                        if (externalAiConfig.isExternalActive) {
                            MaterialTheme.colorScheme.primary
                        } else {
                            MaterialTheme.colorScheme.outlineVariant
                        }
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Filled.Key,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(22.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Model AI & API Key ngoài",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = if (externalAiConfig.isExternalActive) {
                                        "Đang dùng: ${externalAiConfig.statusLabel} (${externalAiConfig.maskedApiKey})"
                                    } else {
                                        "Hỗ trợ OpenAI, Gemini Key, Claude, OpenRouter, Groq, DeepSeek & chuẩn OpenAI-Compatible."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        OutlinedButton(
                            onClick = {
                                onDismiss()
                                onOpenAiProviderSettings()
                            },
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .testTag("sheet_open_ai_provider_btn")
                        ) {
                            Text(
                                if (externalAiConfig.isExternalActive) {
                                    "Đổi Model / Sửa API Key ngoài"
                                } else {
                                    "Gắn API Key / OpenAI-Compatible"
                                }
                            )
                        }
                    }
                }
            }

            // Chọn danh tính đang tra cứu để tính vai vế chính xác
            Text(
                text = stringResource(R.string.sheet_active_member_section),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                livingMembers.take(5).forEach { member ->
                    val isSelected = activeMember?.id == member.id
                    Surface(
                        onClick = { onSelectActiveMember(member) },
                        shape = MaterialTheme.shapes.small,
                        color = if (isSelected) {
                            MaterialTheme.colorScheme.primaryContainer
                        } else {
                            MaterialTheme.colorScheme.surface
                        },
                        border = BorderStroke(
                            width = if (isSelected) 1.5.dp else 1.dp,
                            color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .testTag("select_member_${member.id}")
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${member.fullName} (Đời ${member.generation})",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium
                                )
                                val alias = member.aliases.firstOrNull()
                                Text(
                                    text = listOfNotNull(alias, member.location.takeIf { it.isNotBlank() })
                                        .joinToString(" • "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            if (isSelected) {
                                Icon(
                                    imageVector = Icons.Filled.CheckCircle,
                                    contentDescription = "Đang chọn",
                                    tint = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                }
            }

            // Thao tác nhanh Admin / Human-in-the-Loop
            Text(
                text = stringResource(R.string.sheet_quick_tools_section),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = { onQuickPromptAndClose("Xem vòng tròn hỗ trợ") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("sheet_view_support_btn"),
                    shape = MaterialTheme.shapes.small
                ) {
                    Icon(Icons.Filled.VolunteerActivism, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Xem Vòng tròn hỗ trợ chi họ")
                }

                OutlinedButton(
                    onClick = {
                        onQuickPromptAndClose("Tạo yêu cầu hỗ trợ: Kết nối thực tập ngành xây dựng cho cháu Nam")
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("sheet_draft_support_btn"),
                    shape = MaterialTheme.shapes.small
                ) {
                    Icon(Icons.Filled.PlaylistAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Soạn yêu cầu Vòng tròn hỗ trợ (Xác nhận)")
                }

                OutlinedButton(
                    onClick = {
                        onQuickPromptAndClose("Thêm thành viên: Ngô Gia Bảo, 0912998877")
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .testTag("sheet_draft_member_btn"),
                    shape = MaterialTheme.shapes.small
                ) {
                    Icon(Icons.Filled.GroupAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Thêm thành viên gia phả mới (Xác nhận)")
                }
            }

            // Tài khoản Cloud & Đồng bộ Firebase
            Text(
                text = "Tài khoản & Đồng bộ Cloud Chi họ",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (!authState.isFirebaseConfigured) {
                        Text(
                            text = "Chế độ cục bộ (chưa nạp cấu hình Firebase google-services.json). Dữ liệu vẫn hoạt động bình thường trên máy.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else if (authState.isSignedIn) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Filled.AccountCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = authState.displayName ?: "Thành viên Họ Ngô",
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Text(
                                    text = "${authState.email.orEmpty()} • Quyền: ${authState.role.firestoreValue}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = onSyncCloudSeed,
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(Icons.Filled.CloudUpload, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Đồng bộ Cloud")
                            }
                            OutlinedButton(
                                onClick = onSignOut,
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(Icons.Filled.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Đăng xuất")
                            }
                        }
                    } else {
                        Text(
                            text = "Đăng nhập bằng Google để đồng bộ gia phả chi họ trực tuyến và sử dụng trợ lý Gemini AI.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Button(
                            onClick = onGoogleSignIn,
                            enabled = !authState.isBusy,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(if (authState.isBusy) "Đang đăng nhập…" else "Đăng nhập bằng Google")
                        }
                        TextButton(onClick = { showEmailForm = !showEmailForm }) {
                            Text(if (showEmailForm) "Ẩn đăng nhập Email" else "Hoặc đăng nhập bằng Email / Mật khẩu")
                        }
                        if (showEmailForm) {
                            OutlinedTextField(
                                value = nameInput,
                                onValueChange = { nameInput = it },
                                label = { Text("Họ tên (khi tạo mới)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = emailInput,
                                onValueChange = { emailInput = it },
                                label = { Text("Email") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = passwordInput,
                                onValueChange = { passwordInput = it },
                                label = { Text("Mật khẩu (>= 6 ký tự)") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = { onEmailSignIn(emailInput, passwordInput) },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Đăng nhập")
                                }
                                Button(
                                    onClick = { onEmailRegister(emailInput, passwordInput, nameInput) },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Đăng ký")
                                }
                            }
                        }
                        authState.errorMessage?.let { err ->
                            Text(
                                text = err,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }
            }

            // Trạng thái kiến trúc dữ liệu 2 tầng
            Text(
                text = stringResource(R.string.sheet_data_tiers_section),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Filled.Storage,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.tertiary,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (authState.isFirebaseConfigured) {
                                "Tầng 1 (Public RAG ngotoc.vn): $knowledgeCount bài • Đồng bộ Cloud Firestore"
                            } else {
                                "Tầng 1 (Public RAG ngotoc.vn): $knowledgeCount bài mẫu • Chờ nối RAG nội bộ"
                            },
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Filled.Storage,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (authState.isFirebaseConfigured) {
                                "Tầng 2 (Private DB Chi họ): ${allMembers.size} hồ sơ (Room + Cloud Firestore)"
                            } else {
                                "Tầng 2 (Private DB Chi họ): ${allMembers.size} hồ sơ gia phả (Room SQLite cục bộ)"
                            },
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = if (isCloudGeminiConnected) Icons.Filled.CloudDone else Icons.Filled.CloudOff,
                            contentDescription = null,
                            tint = if (isCloudGeminiConnected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.secondary,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = when {
                                externalAiConfig.isExternalActive ->
                                    "Model AI ngoài đang bật: ${externalAiConfig.statusLabel}"
                                isCloudGeminiConnected ->
                                    "Gemini AI trực tuyến: Đã bật Firebase AI Logic"
                                else ->
                                    "AI mặc định: Cục bộ (có thể gắn API Key ngoài ở mục trên)"
                            },
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}
