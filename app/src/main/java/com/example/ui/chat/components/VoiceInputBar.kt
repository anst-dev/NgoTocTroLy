package com.example.ui.chat.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Celebration
import androidx.compose.material.icons.filled.Diversity3
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.example.R

data class QuickActionChipItem(
    val id: String,
    val labelRes: Int,
    val queryPrompt: String,
    val icon: ImageVector
)

private val QUICK_ACTION_CHIPS = listOf(
    QuickActionChipItem(
        id = "chip_memorials",
        labelRes = R.string.chip_upcoming_memorials,
        queryPrompt = "Giỗ sắp tới",
        icon = Icons.Filled.CalendarMonth
    ),
    QuickActionChipItem(
        id = "chip_tet",
        labelRes = R.string.chip_tet_schedule,
        queryPrompt = "Lịch chúc Tết",
        icon = Icons.Filled.Celebration
    ),
    QuickActionChipItem(
        id = "chip_mentor",
        labelRes = R.string.chip_find_mentor,
        queryPrompt = "Tìm Mentor",
        icon = Icons.Filled.Diversity3
    ),
    QuickActionChipItem(
        id = "chip_history",
        labelRes = R.string.chip_clan_history,
        queryPrompt = "Nghe lịch sử họ Ngô",
        icon = Icons.Filled.AutoStories
    )
)

@Composable
fun VoiceChatBottomBar(
    inputText: String,
    isProcessing: Boolean,
    isRecording: Boolean,
    recordingAmplitude: Float,
    recordingElapsedMillis: Long,
    onInputTextChanged: (String) -> Unit,
    onSendClicked: () -> Unit,
    onQuickChipClicked: (String) -> Unit,
    onPushToTalkPressStart: () -> Unit,
    onPushToTalkRelease: () -> Unit,
    onPushToTalkCancel: () -> Unit,
    modifier: Modifier = Modifier,
    applyNavigationBarsPadding: Boolean = true
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 4.dp,
        shadowElevation = 6.dp
    ) {
        val barModifier = Modifier
            .fillMaxWidth()
            .let { if (applyNavigationBarsPadding) it.navigationBarsPadding() else it }
            .imePadding()
            .padding(top = 8.dp, bottom = 10.dp)
        Column(modifier = barModifier) {
            // 4 Quick Action Chips cuộn ngang phía trên ô nhập
            LazyRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("quick_action_chips_row"),
                contentPadding = PaddingValues(horizontal = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(QUICK_ACTION_CHIPS, key = { it.id }) { chip ->
                    val label = stringResource(chip.labelRes)
                    AssistChip(
                        onClick = { onQuickChipClicked(chip.queryPrompt) },
                        enabled = !isProcessing && !isRecording,
                        label = {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelLarge
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = chip.icon,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(19.dp)
                            )
                        },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                            labelColor = MaterialTheme.colorScheme.onSurface
                        ),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .testTag(chip.id)
                    )
                }
            }

            // Thanh sóng âm trực tiếp khi đang bấm giữ Push-to-Talk
            AnimatedVisibility(
                visible = isRecording,
                enter = fadeIn() + expandVertically(),
                exit = fadeOut() + shrinkVertically()
            ) {
                RecordingWaveformBanner(
                    amplitude = recordingAmplitude,
                    elapsedMillis = recordingElapsedMillis,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 6.dp)
                )
            }

            Spacer(modifier = Modifier.height(6.dp))

            // Hàng nhập liệu bên trái + Nút Push-to-Talk cỡ lớn nổi bật bên phải
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = inputText,
                    onValueChange = onInputTextChanged,
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 54.dp)
                        .testTag("chat_text_input"),
                    placeholder = {
                        Text(
                            text = stringResource(R.string.chat_input_placeholder),
                            style = MaterialTheme.typography.bodyMedium,
                            maxLines = 1
                        )
                    },
                    textStyle = MaterialTheme.typography.bodyLarge,
                    maxLines = 3,
                    shape = RoundedCornerShape(24.dp),
                    enabled = !isRecording,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { onSendClicked() }),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = MaterialTheme.colorScheme.primary,
                        unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                        focusedContainerColor = MaterialTheme.colorScheme.background,
                        unfocusedContainerColor = MaterialTheme.colorScheme.background
                    ),
                    trailingIcon = {
                        if (inputText.isNotBlank() && !isRecording) {
                            IconButton(
                                onClick = onSendClicked,
                                enabled = !isProcessing,
                                modifier = Modifier
                                    .size(48.dp)
                                    .testTag("send_text_button"),
                                colors = IconButtonDefaults.iconButtonColors(
                                    contentColor = MaterialTheme.colorScheme.primary
                                )
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.Send,
                                    contentDescription = stringResource(R.string.send_message_desc)
                                )
                            }
                        }
                    }
                )

                PushToTalkMicButton(
                    isRecording = isRecording,
                    amplitude = recordingAmplitude,
                    onPressStart = onPushToTalkPressStart,
                    onPressRelease = onPushToTalkRelease,
                    onPressCancel = onPushToTalkCancel
                )
            }
        }
    }
}

@Composable
private fun PushToTalkMicButton(
    isRecording: Boolean,
    amplitude: Float,
    onPressStart: () -> Unit,
    onPressRelease: () -> Unit,
    onPressCancel: () -> Unit
) {
    val pttDescription = stringResource(R.string.ptt_button_desc)
    val currentOnPressStart by androidx.compose.runtime.rememberUpdatedState(onPressStart)
    val currentOnPressRelease by androidx.compose.runtime.rememberUpdatedState(onPressRelease)
    val currentOnPressCancel by androidx.compose.runtime.rememberUpdatedState(onPressCancel)
    val animatedAmp by animateFloatAsState(
        targetValue = if (isRecording) amplitude.coerceIn(0.15f, 1f) else 0f,
        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
        label = "ptt_amplitude"
    )
    val primaryColor = MaterialTheme.colorScheme.primary
    val goldColor = MaterialTheme.colorScheme.secondary

    Box(
        modifier = Modifier
            .size(68.dp)
            .testTag("push_to_talk_button")
            .semantics { contentDescription = pttDescription }
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = {
                        currentOnPressStart()
                        val released = tryAwaitRelease()
                        if (released) {
                            currentOnPressRelease()
                        } else {
                            currentOnPressCancel()
                        }
                    }
                )
            },
        contentAlignment = Alignment.Center
    ) {
        // Vòng sóng âm lan tỏa khi đang giữ nút nói
        if (isRecording) {
            Canvas(modifier = Modifier.size(68.dp)) {
                val center = Offset(size.width / 2f, size.height / 2f)
                val outerRadius = (size.minDimension / 2f) * (0.78f + animatedAmp * 0.22f)
                val innerRadius = (size.minDimension / 2f) * (0.68f + animatedAmp * 0.14f)
                drawCircle(
                    color = primaryColor.copy(alpha = 0.20f),
                    radius = outerRadius,
                    center = center
                )
                drawCircle(
                    color = goldColor.copy(alpha = 0.35f),
                    radius = innerRadius,
                    center = center
                )
            }
        }

        Surface(
            modifier = Modifier.size(58.dp),
            shape = CircleShape,
            color = if (isRecording) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.primary,
            shadowElevation = if (isRecording) 8.dp else 4.dp
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = Icons.Filled.Mic,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(30.dp)
                )
            }
        }
    }
}

@Composable
private fun RecordingWaveformBanner(
    amplitude: Float,
    elapsedMillis: Long,
    modifier: Modifier = Modifier
) {
    val barColor = MaterialTheme.colorScheme.primary
    val seconds = elapsedMillis / 1000
    val tenths = (elapsedMillis % 1000) / 100

    Surface(
        modifier = modifier.testTag("recording_waveform_banner"),
        color = MaterialTheme.colorScheme.primaryContainer,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Canvas(modifier = Modifier.size(width = 52.dp, height = 22.dp)) {
                    val bars = 7
                    val spacing = 4.dp.toPx()
                    val barWidth = (size.width - spacing * (bars - 1)) / bars
                    val weights = floatArrayOf(0.45f, 0.75f, 1.0f, 0.85f, 1.0f, 0.70f, 0.50f)
                    for (i in 0 until bars) {
                        val heightFraction = (0.25f + amplitude * weights[i] * 0.75f).coerceIn(0.2f, 1f)
                        val barH = size.height * heightFraction
                        val top = (size.height - barH) / 2f
                        drawRoundRect(
                            color = barColor,
                            topLeft = Offset(i * (barWidth + spacing), top),
                            size = Size(barWidth, barH),
                            cornerRadius = CornerRadius(barWidth / 2f, barWidth / 2f)
                        )
                    }
                }
                Spacer(modifier = Modifier.width(10.dp))
                Text(
                    text = stringResource(R.string.ptt_recording_hint),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onPrimaryContainer
                )
            }
            Text(
                text = "${seconds}.${tenths}s",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
        }
    }
}
