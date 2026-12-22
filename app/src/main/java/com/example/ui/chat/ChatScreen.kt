package com.example.ui.chat

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.StopCircle
import androidx.compose.material.icons.filled.TempleBuddhist
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.domain.model.ChatMessage
import com.example.domain.model.MessageSender
import com.example.domain.model.RichCardPayload
import com.example.ui.chat.components.ProfileAdminSheet
import com.example.ui.chat.components.RichCardRenderer
import com.example.ui.chat.components.VoiceChatBottomBar
import com.example.ui.settings.AiProviderConfigSheet
import kotlinx.coroutines.launch

@Composable
fun ChatScreen(
    viewModel: ChatViewModel,
    modifier: Modifier = Modifier
) {
    val snackbarHostState = remember { SnackbarHostState() }
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val activity = LocalContext.current as? Activity

    LaunchedEffect(uiState.bannerErrorMessage) {
        val err = uiState.bannerErrorMessage
        if (!err.isNullOrBlank()) {
            snackbarHostState.showSnackbar(err)
            viewModel.clearBannerError()
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            NgoTocTopBar(
                activeMemberName = uiState.activeMember?.fullName,
                isTtsEnabled = uiState.isTtsAutoReadEnabled,
                onToggleTts = viewModel::toggleTtsAutoRead,
                onOpenProfile = { viewModel.setProfileSheetVisible(true) }
            )
        }
    ) { innerPadding ->
        ChatPaneContent(
            viewModel = viewModel,
            snackbarHostState = snackbarHostState,
            applyBottomNavBarPadding = true,
            modifier = Modifier.padding(innerPadding)
        )
    }

    if (uiState.showProfileSheet) {
        ProfileAdminSheet(
            activeMember = uiState.activeMember,
            allMembers = uiState.allMembers,
            largeTextMode = uiState.largeTextMode,
            isAdminOrElder = uiState.isAdminOrElder,
            knowledgeCount = uiState.knowledgeCount,
            authState = uiState.authState,
            isCloudGeminiConnected = uiState.isCloudGeminiConnected,
            externalAiConfig = uiState.externalAiConfig,
            onOpenAiProviderSettings = { viewModel.setAiProviderSheetVisible(true) },
            onSelectActiveMember = viewModel::selectActiveMember,
            onToggleLargeText = viewModel::toggleLargeTextMode,
            onToggleAdminOrElder = viewModel::toggleAdminOrElder,
            onGoogleSignIn = { activity?.let(viewModel::signInWithGoogle) },
            onEmailSignIn = viewModel::signInWithEmail,
            onEmailRegister = viewModel::registerWithEmail,
            onSignOut = viewModel::signOutAccount,
            onSyncCloudSeed = viewModel::syncSeedDataToCloud,
            onQuickPromptAndClose = { prompt ->
                viewModel.setProfileSheetVisible(false)
                viewModel.sendTextQuery(prompt)
            },
            onDismiss = { viewModel.setProfileSheetVisible(false) }
        )
    }

    if (uiState.showAiProviderSheet) {
        AiProviderConfigSheet(
            currentConfig = uiState.externalAiConfig,
            connectionTestState = uiState.aiConnectionTestState,
            onTestConnection = viewModel::testExternalAiConnection,
            onSaveConfig = { viewModel.saveExternalAiConfig(it) },
            onResetToDefault = viewModel::resetExternalAiConfig,
            onClearTestState = viewModel::clearAiConnectionTestState,
            onDismiss = { viewModel.setAiProviderSheetVisible(false) }
        )
    }
}

@Composable
fun ChatPaneContent(
    viewModel: ChatViewModel,
    snackbarHostState: SnackbarHostState,
    applyBottomNavBarPadding: Boolean,
    modifier: Modifier = Modifier
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val listState = rememberLazyListState()
    val coroutineScope = rememberCoroutineScope()

    val micDeniedMsg = stringResource(R.string.mic_permission_denied)

    val audioPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            coroutineScope.launch {
                snackbarHostState.showSnackbar("Đã cấp quyền Micro — mời giữ nút Mic để nói.")
            }
        } else {
            coroutineScope.launch {
                snackbarHostState.showSnackbar(micDeniedMsg)
            }
        }
    }

    // Tự động cuộn xuống tin nhắn mới nhất
    LaunchedEffect(uiState.messages.size, uiState.isProcessing) {
        if (uiState.messages.isNotEmpty()) {
            listState.animateScrollToItem(uiState.messages.lastIndex)
        }
    }

    val backgroundBrush = Brush.verticalGradient(
        colors = listOf(
            MaterialTheme.colorScheme.background,
            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
            MaterialTheme.colorScheme.background
        )
    )

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(backgroundBrush)
    ) {
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentAlignment = Alignment.TopCenter
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .widthIn(max = 680.dp)
            ) {
                // Thanh trạng thái Model AI ngoài hoặc thông báo gắn API Key
                if (uiState.externalAiConfig.isExternalActive) {
                    ActiveExternalAiBanner(
                        statusLabel = uiState.externalAiConfig.statusLabel,
                        onOpenSettings = { viewModel.setAiProviderSheetVisible(true) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    )
                } else {
                    AnimatedVisibility(visible = !uiState.isCloudGeminiConnected && uiState.showAiNoticeBanner) {
                        AiPlaceholderNoticeBanner(
                            onOpenAiSettings = { viewModel.setAiProviderSheetVisible(true) },
                            onDismiss = viewModel::dismissAiNoticeBanner,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 8.dp)
                        )
                    }
                }

                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .testTag("chat_message_list"),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    items(uiState.messages, key = { it.id }) { message ->
                        ChatMessageRow(
                            message = message,
                            activeMemberId = uiState.activeMember?.id,
                            isAdminOrElder = uiState.isAdminOrElder,
                            speakingMessageId = uiState.speakingMessageId,
                            onSpeakToggle = { text -> viewModel.toggleSpeakMessage(message.id, text) },
                            onTetRsvpSelected = { scheduleId, status ->
                                viewModel.onTetRsvpSelected(message.id, scheduleId, status)
                            },
                            onToggleSupportResolved = { reqId ->
                                viewModel.onToggleSupportResolved(message.id, reqId)
                            },
                            onConfirmWrite = { viewModel.onConfirmWriteAction(message.id) },
                            onCancelWrite = { viewModel.onCancelWriteAction(message.id) }
                        )
                    }

                    if (uiState.isProcessing) {
                        item(key = "typing_indicator") {
                            AssistantTypingRow()
                        }
                    }
                }
            }
        }

        VoiceChatBottomBar(
            inputText = uiState.inputText,
            isProcessing = uiState.isProcessing,
            isRecording = uiState.isRecording,
            recordingAmplitude = uiState.recordingAmplitude,
            recordingElapsedMillis = uiState.recordingElapsedMillis,
            onInputTextChanged = viewModel::onInputTextChanged,
            onSendClicked = viewModel::sendCurrentInput,
            onQuickChipClicked = viewModel::sendTextQuery,
            onPushToTalkPressStart = {
                val hasMic = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
                if (hasMic) {
                    viewModel.startVoiceRecording()
                } else {
                    audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            },
            onPushToTalkRelease = {
                viewModel.stopVoiceRecordingAndSend()
            },
            onPushToTalkCancel = {
                viewModel.cancelVoiceRecording()
            },
            applyNavigationBarsPadding = applyBottomNavBarPadding
        )
    }
}

@Composable
private fun NgoTocTopBar(
    activeMemberName: String?,
    isTtsEnabled: Boolean,
    onToggleTts: () -> Unit,
    onOpenProfile: () -> Unit
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 2.dp,
        shadowElevation = 3.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Biểu trưng Họ Ngô
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Filled.TempleBuddhist,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.secondaryContainer,
                    modifier = Modifier.size(24.dp)
                )
            }

            Spacer(modifier = Modifier.width(10.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.app_name),
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = activeMemberName?.let { "Xin chào, $it" }
                        ?: stringResource(R.string.app_subtitle),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            // Nút bật / tắt tự động đọc TTS (vùng chạm >= 48dp)
            Surface(
                onClick = onToggleTts,
                shape = RoundedCornerShape(20.dp),
                color = if (isTtsEnabled) {
                    MaterialTheme.colorScheme.primaryContainer
                } else {
                    MaterialTheme.colorScheme.surfaceVariant
                },
                border = BorderStroke(
                    width = 1.dp,
                    color = if (isTtsEnabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                ),
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .testTag("tts_toggle_button")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = if (isTtsEnabled) Icons.Filled.VolumeUp else Icons.Filled.VolumeOff,
                        contentDescription = if (isTtsEnabled) {
                            stringResource(R.string.tts_toggle_on_desc)
                        } else {
                            stringResource(R.string.tts_toggle_off_desc)
                        },
                        tint = if (isTtsEnabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (isTtsEnabled) "Đọc" else "Tắt",
                        style = MaterialTheme.typography.labelLarge,
                        color = if (isTtsEnabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(modifier = Modifier.width(6.dp))

            // Nút Hồ sơ / Admin (vùng chạm >= 48dp)
            IconButton(
                onClick = onOpenProfile,
                modifier = Modifier
                    .size(48.dp)
                    .testTag("profile_admin_button")
            ) {
                Icon(
                    imageVector = Icons.Filled.AccountCircle,
                    contentDescription = stringResource(R.string.profile_admin_desc),
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(30.dp)
                )
            }
        }
    }
}

@Composable
private fun ActiveExternalAiBanner(
    statusLabel: String,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier.testTag("active_external_ai_banner"),
        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.85f),
        shape = MaterialTheme.shapes.small,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, top = 4.dp, bottom = 4.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Filled.Key,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = "AI đang dùng: $statusLabel",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            TextButton(
                onClick = onOpenSettings,
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .testTag("chat_change_ai_provider_btn")
            ) {
                Text("Đổi model")
            }
        }
    }
}

@Composable
private fun AiPlaceholderNoticeBanner(
    onOpenAiSettings: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier.testTag("ai_placeholder_notice_banner"),
        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.78f),
        shape = MaterialTheme.shapes.small,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.secondary.copy(alpha = 0.5f))
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, top = 8.dp, bottom = 6.dp, end = 4.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Filled.Info,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.ai_placeholder_notice_title),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = stringResource(R.string.ai_placeholder_notice_body),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer
                    )
                }
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier
                        .size(48.dp)
                        .testTag("dismiss_ai_notice_button")
                ) {
                    Icon(
                        imageVector = Icons.Filled.Close,
                        contentDescription = "Đóng thông báo",
                        tint = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
            TextButton(
                onClick = onOpenAiSettings,
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .testTag("banner_open_ai_provider_btn")
            ) {
                Icon(
                    imageVector = Icons.Filled.Key,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text("Gắn API Key ngoài (OpenAI / Gemini / Claude / OpenAI-Compatible)")
            }
        }
    }
}

@Composable
private fun ChatMessageRow(
    message: ChatMessage,
    activeMemberId: String?,
    isAdminOrElder: Boolean,
    speakingMessageId: String?,
    onSpeakToggle: (String) -> Unit,
    onTetRsvpSelected: (String, com.example.domain.model.RsvpStatus) -> Unit,
    onToggleSupportResolved: (String) -> Unit,
    onConfirmWrite: () -> Unit,
    onCancelWrite: () -> Unit
) {
    val isUser = message.sender == MessageSender.USER
    val isSpeakingThis = speakingMessageId == message.id

    if (isUser) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
        ) {
            Surface(
                color = MaterialTheme.colorScheme.primary,
                shape = RoundedCornerShape(
                    topStart = 20.dp,
                    topEnd = 6.dp,
                    bottomStart = 20.dp,
                    bottomEnd = 20.dp
                ),
                shadowElevation = 1.dp,
                modifier = Modifier.widthIn(max = 310.dp)
            ) {
                Text(
                    text = message.text,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                )
            }
        }
    } else {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Bong bóng lời dẫn của Trợ lý Ngô Tộc AI
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = RoundedCornerShape(
                    topStart = 6.dp,
                    topEnd = 20.dp,
                    bottomStart = 20.dp,
                    bottomEnd = 20.dp
                ),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top
                    ) {
                        Text(
                            text = message.text,
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(
                            onClick = { onSpeakToggle(message.speechText) },
                            modifier = Modifier
                                .size(48.dp)
                                .testTag("speak_message_${message.id}")
                        ) {
                            Icon(
                                imageVector = if (isSpeakingThis) Icons.Filled.StopCircle else Icons.Filled.VolumeUp,
                                contentDescription = stringResource(R.string.action_read_aloud_desc),
                                tint = if (isSpeakingThis) {
                                    MaterialTheme.colorScheme.secondary
                                } else {
                                    MaterialTheme.colorScheme.primary
                                }
                            )
                        }
                    }

                    // Nhãn công cụ thật đã gọi & trạng thái AI mẫu (minh bạch)
                    if (message.toolUsed != null || message.isSampleAiOutput) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            if (message.toolUsed != null) {
                                Surface(
                                    color = MaterialTheme.colorScheme.surfaceVariant,
                                    shape = RoundedCornerShape(6.dp)
                                ) {
                                    Text(
                                        text = "Tool: ${message.toolUsed}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    )
                                }
                            }
                            if (message.isSampleAiOutput) {
                                Text(
                                    text = "AI mẫu • Cần Firebase cho Gemini",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                            }
                        }
                    }
                }
            }

            // Trình render Rich Card động (7 loại thẻ tương tác ngoài TEXT)
            if (message.payload !is RichCardPayload.TextOnly) {
                RichCardRenderer(
                    messageId = message.id,
                    payload = message.payload,
                    activeMemberId = activeMemberId,
                    isAdminOrElder = isAdminOrElder,
                    speakingMessageId = speakingMessageId,
                    onTetRsvpSelected = onTetRsvpSelected,
                    onToggleSupportResolved = onToggleSupportResolved,
                    onTogglePlayAudio = onSpeakToggle,
                    onConfirmWrite = onConfirmWrite,
                    onCancelWrite = onCancelWrite
                )
            }
        }
    }
}

@Composable
private fun AssistantTypingRow() {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.primary
            )
            Text(
                text = "Đang tra cứu sổ gia phả & kho tri thức…",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
