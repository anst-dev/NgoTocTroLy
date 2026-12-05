package com.example.ui.chat.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.StopCircle
import androidx.compose.material.icons.filled.TaskAlt
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.domain.model.ConfirmWriteState
import com.example.domain.model.NgoTocKnowledge
import com.example.domain.model.RichCardPayload
import com.example.domain.model.RsvpStatus
import com.example.domain.model.SupportRequest
import com.example.domain.model.SupportStatus
import com.example.domain.model.SupportVisibility
import com.example.platform.ClanIntentHelper

/**
 * 5. SUPPORT_CARD — Thẻ Vòng tròn hỗ trợ kèm badge mức độ riêng tư (ALL_CLAN / CORE_ELDERS_ONLY)
 */
@Composable
fun SupportListRichCard(
    requests: List<SupportRequest>,
    canManageStatus: Boolean,
    onToggleResolved: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .testTag("support_card_list"),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        requests.forEach { item ->
            val isPrivateElders = item.visibility == SupportVisibility.CORE_ELDERS_ONLY
            val isResolved = item.status == SupportStatus.RESOLVED

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = MaterialTheme.shapes.medium,
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(
                    width = 1.2.dp,
                    color = if (isPrivateElders) MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)
                    else MaterialTheme.colorScheme.outline
                ),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        // Badge mức độ riêng tư
                        Surface(
                            color = if (isPrivateElders) {
                                MaterialTheme.colorScheme.primaryContainer
                            } else {
                                MaterialTheme.colorScheme.secondaryContainer
                            },
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = if (isPrivateElders) Icons.Filled.Lock else Icons.Filled.Public,
                                    contentDescription = null,
                                    tint = if (isPrivateElders) {
                                        MaterialTheme.colorScheme.onPrimaryContainer
                                    } else {
                                        MaterialTheme.colorScheme.onSecondaryContainer
                                    },
                                    modifier = Modifier.size(15.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = item.visibility.displayLabel,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (isPrivateElders) {
                                        MaterialTheme.colorScheme.onPrimaryContainer
                                    } else {
                                        MaterialTheme.colorScheme.onSecondaryContainer
                                    },
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }

                        // Trạng thái OPEN / RESOLVED
                        Surface(
                            color = if (isResolved) {
                                MaterialTheme.colorScheme.tertiaryContainer
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            },
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text(
                                text = item.status.displayLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (isResolved) {
                                    MaterialTheme.colorScheme.onTertiaryContainer
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    Text(
                        text = item.title,
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = item.description,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (item.createdByName.isNotBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Người đăng: ${item.createdByName}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }

                    if (canManageStatus) {
                        Spacer(modifier = Modifier.height(12.dp))
                        OutlinedButton(
                            onClick = { onToggleResolved(item.id) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .testTag("support_toggle_status_${item.id}"),
                            shape = MaterialTheme.shapes.small
                        ) {
                            Icon(Icons.Filled.TaskAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(if (isResolved) "Mở lại yêu cầu hỗ trợ" else "Đánh dấu đã hoàn thành")
                        }
                    }
                }
            }
        }
    }
}

/**
 * 6. HISTORY_STORY_CARD — Tri thức công khai Tầng 1 từ ngotoc.vn
 * BẮT BUỘC có dòng "Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)" và nút mở source_url.
 */
@Composable
fun HistoryStoryRichCard(
    messageId: String,
    knowledge: NgoTocKnowledge,
    sourceAttribution: String,
    isCurrentlySpeaking: Boolean,
    onTogglePlayAudio: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val fullNarration = "${knowledge.title}. ${knowledge.contentChunk}. $sourceAttribution"

    Card(
        modifier = modifier
            .fillMaxWidth()
            .testTag("history_story_card_${knowledge.id}"),
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.3.dp, MaterialTheme.colorScheme.secondary.copy(alpha = 0.7f)),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = Icons.Filled.AutoStories,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(22.dp)
                )
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = knowledge.category.displayLabel.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Text(
                text = knowledge.title,
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = knowledge.contentChunk,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface
            )

            Spacer(modifier = Modifier.height(12.dp))
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Spacer(modifier = Modifier.height(8.dp))

            // Ghi nguồn bắt buộc theo quy tắc bản quyền ngotoc.vn
            Text(
                text = sourceAttribution,
                style = MaterialTheme.typography.bodySmall,
                fontStyle = FontStyle.Italic,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.testTag("ngotoc_attribution_text")
            )

            Spacer(modifier = Modifier.height(12.dp))

            Button(
                onClick = { onTogglePlayAudio(fullNarration) },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 50.dp)
                    .testTag("history_play_audio_$messageId"),
                shape = MaterialTheme.shapes.small,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isCurrentlySpeaking) {
                        MaterialTheme.colorScheme.secondary
                    } else {
                        MaterialTheme.colorScheme.primary
                    }
                )
            ) {
                Icon(
                    imageVector = if (isCurrentlySpeaking) Icons.Filled.StopCircle else Icons.Filled.VolumeUp,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = if (isCurrentlySpeaking) {
                        stringResource(R.string.action_stop_story)
                    } else {
                        stringResource(R.string.action_play_story)
                    }
                )
            }

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = { ClanIntentHelper.openUrl(context, knowledge.sourceUrl) },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .testTag("history_open_source_${knowledge.id}"),
                shape = MaterialTheme.shapes.small
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.OpenInNew,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(stringResource(R.string.action_read_source))
            }
        }
    }
}

/**
 * 7. CONFIRM_WRITE_CARD — Thẻ xác nhận ghi dữ liệu (Human-in-the-Loop)
 * Chỉ ghi vào DB khi người dùng bấm "Xác nhận lưu".
 */
@Composable
fun ConfirmWriteRichCard(
    messageId: String,
    payload: RichCardPayload.ConfirmWrite,
    onConfirm: () -> Unit,
    onCancel: () -> Unit,
    modifier: Modifier = Modifier
) {
    val isPending = payload.state == ConfirmWriteState.PENDING

    Card(
        modifier = modifier
            .fillMaxWidth()
            .testTag("confirm_write_card_$messageId"),
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(
            width = 1.5.dp,
            color = when (payload.state) {
                ConfirmWriteState.PENDING -> MaterialTheme.colorScheme.secondary
                ConfirmWriteState.CONFIRMED -> MaterialTheme.colorScheme.tertiary
                ConfirmWriteState.CANCELLED -> MaterialTheme.colorScheme.outline
            }
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Filled.EditNote,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(24.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = payload.action.actionTitle,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    fontWeight = FontWeight.Bold
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                shape = MaterialTheme.shapes.small,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    payload.action.summaryFields.forEach { (label, value) ->
                        Column {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = value,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface,
                                fontWeight = FontWeight.Medium
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            if (isPending) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = onConfirm,
                        modifier = Modifier
                            .weight(1.2f)
                            .heightIn(min = 50.dp)
                            .testTag("confirm_save_button_$messageId"),
                        shape = MaterialTheme.shapes.small,
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.tertiary)
                    ) {
                        Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.action_confirm_save))
                    }

                    OutlinedButton(
                        onClick = onCancel,
                        modifier = Modifier
                            .weight(0.8f)
                            .heightIn(min = 50.dp)
                            .testTag("confirm_cancel_button_$messageId"),
                        shape = MaterialTheme.shapes.small
                    ) {
                        Icon(Icons.Filled.Close, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.action_cancel_write))
                    }
                }
            } else {
                Surface(
                    color = if (payload.state == ConfirmWriteState.CONFIRMED) {
                        MaterialTheme.colorScheme.tertiaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant
                    },
                    shape = MaterialTheme.shapes.small,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = payload.resultNote ?: if (payload.state == ConfirmWriteState.CONFIRMED) {
                            "Đã xác nhận lưu."
                        } else {
                            "Đã hủy thao tác."
                        },
                        style = MaterialTheme.typography.labelLarge,
                        color = if (payload.state == ConfirmWriteState.CONFIRMED) {
                            MaterialTheme.colorScheme.onTertiaryContainer
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
        }
    }
}

/**
 * Bộ điều phối Generative UI cho toàn bộ 8 ui_type.
 */
@Composable
fun RichCardRenderer(
    messageId: String,
    payload: RichCardPayload,
    activeMemberId: String?,
    isAdminOrElder: Boolean,
    speakingMessageId: String?,
    onTetRsvpSelected: (scheduleId: String, status: RsvpStatus) -> Unit,
    onToggleSupportResolved: (requestId: String) -> Unit,
    onTogglePlayAudio: (textToRead: String) -> Unit,
    onConfirmWrite: () -> Unit,
    onCancelWrite: () -> Unit,
    modifier: Modifier = Modifier
) {
    when (payload) {
        is RichCardPayload.TextOnly -> Unit
        is RichCardPayload.MemorialList -> MemorialCardList(
            memorials = payload.memorials,
            modifier = modifier
        )
        is RichCardPayload.MemberProfile -> MemberRichCard(
            data = payload.memberWithRelation,
            modifier = modifier
        )
        is RichCardPayload.TetScheduleCard -> TetRsvpRichCard(
            schedule = payload.schedule,
            activeMemberId = activeMemberId,
            onRsvpSelected = { status -> onTetRsvpSelected(payload.schedule.id, status) },
            modifier = modifier
        )
        is RichCardPayload.MentorList -> MentorListRichCard(
            queryTopic = payload.queryTopic,
            mentors = payload.mentors,
            modifier = modifier
        )
        is RichCardPayload.SupportList -> SupportListRichCard(
            requests = payload.requests,
            canManageStatus = isAdminOrElder,
            onToggleResolved = onToggleSupportResolved,
            modifier = modifier
        )
        is RichCardPayload.HistoryStory -> HistoryStoryRichCard(
            messageId = messageId,
            knowledge = payload.knowledge,
            sourceAttribution = payload.sourceAttribution,
            isCurrentlySpeaking = speakingMessageId == messageId,
            onTogglePlayAudio = onTogglePlayAudio,
            modifier = modifier
        )
        is RichCardPayload.ConfirmWrite -> ConfirmWriteRichCard(
            messageId = messageId,
            payload = payload,
            onConfirm = onConfirmWrite,
            onCancel = onCancelWrite,
            modifier = modifier
        )
    }
}
