package com.example.ui.settings

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.WifiTethering
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.example.data.ai.AiConnectionTestState
import com.example.data.ai.AiProviderPreset
import com.example.data.ai.AiWireProtocol
import com.example.data.ai.ExternalAiConfig
import com.example.data.ai.OpenAiCompatibleClient

/**
 * Màn hình 1 cột cấu hình Model & API Key ngoài (OpenAI, Gemini Key, Claude, OpenRouter, Groq,
 * DeepSeek và chuẩn OpenAI-Compatible tùy chỉnh).
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AiProviderConfigSheet(
    currentConfig: ExternalAiConfig,
    connectionTestState: AiConnectionTestState,
    onTestConnection: (ExternalAiConfig) -> Unit,
    onSaveConfig: (ExternalAiConfig) -> Unit,
    onResetToDefault: () -> Unit,
    onClearTestState: () -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var selectedPreset by remember(currentConfig) { mutableStateOf(currentConfig.preset) }
    var baseUrl by remember(currentConfig) {
        mutableStateOf(
            if (currentConfig.preset == AiProviderPreset.BUILTIN_DEFAULT) ""
            else currentConfig.effectiveBaseUrl
        )
    }
    var modelId by remember(currentConfig) {
        mutableStateOf(
            if (currentConfig.preset == AiProviderPreset.BUILTIN_DEFAULT) ""
            else currentConfig.effectiveModelId
        )
    }
    var apiKey by remember(currentConfig) { mutableStateOf(currentConfig.apiKey) }
    var showApiKey by remember { mutableStateOf(false) }
    var showAdvancedHeader by remember(currentConfig) {
        mutableStateOf(currentConfig.customHeaderName.isNotBlank())
    }
    var customHeaderName by remember(currentConfig) { mutableStateOf(currentConfig.customHeaderName) }
    var customHeaderValue by remember(currentConfig) { mutableStateOf(currentConfig.customHeaderValue) }

    val draftConfig = ExternalAiConfig(
        preset = selectedPreset,
        baseUrl = baseUrl,
        modelId = modelId,
        apiKey = apiKey,
        customHeaderName = if (showAdvancedHeader) customHeaderName else "",
        customHeaderValue = if (showAdvancedHeader) customHeaderValue else ""
    )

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
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Tiêu đề
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Filled.Key,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(28.dp)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Model AI & API Key ngoài",
                        style = MaterialTheme.typography.headlineSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "Gắn nhà cung cấp thông dụng hoặc bất kỳ máy chủ chuẩn OpenAI-Compatible nào.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Trạng thái đang áp dụng
            Surface(
                color = if (currentConfig.isExternalActive) {
                    MaterialTheme.colorScheme.primaryContainer
                } else {
                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f)
                },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Filled.CloudDone,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(22.dp)
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Đang dùng: ${currentConfig.statusLabel}",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                        if (currentConfig.isExternalActive) {
                            Text(
                                text = "Key: ${currentConfig.maskedApiKey} • ${currentConfig.effectiveBaseUrl}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            // Bước 1: Chọn nhà cung cấp (1 cột rõ ràng)
            Text(
                text = "1. Chọn nhà cung cấp AI",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                AiProviderPreset.entries.forEach { preset ->
                    val isSelected = selectedPreset == preset
                    Surface(
                        onClick = {
                            if (selectedPreset != preset) {
                                selectedPreset = preset
                                baseUrl = preset.defaultBaseUrl
                                modelId = preset.defaultModel
                                onClearTestState()
                            }
                        },
                        shape = RoundedCornerShape(14.dp),
                        color = if (isSelected) {
                            MaterialTheme.colorScheme.primaryContainer
                        } else {
                            MaterialTheme.colorScheme.surface
                        },
                        border = BorderStroke(
                            width = if (isSelected) 1.8.dp else 1.dp,
                            color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 54.dp)
                            .testTag("ai_provider_preset_${preset.name.lowercase()}")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = preset.displayName,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = preset.description,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            if (isSelected) {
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

            // Bước 2: Thông số kết nối khi chọn nhà cung cấp ngoài
            AnimatedVisibility(visible = selectedPreset != AiProviderPreset.BUILTIN_DEFAULT) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    Text(
                        text = "2. Thông số kết nối (${selectedPreset.displayName})",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )

                    val resolvedPreview = if (baseUrl.isNotBlank()) {
                        when (selectedPreset.wireProtocol) {
                            AiWireProtocol.OPENAI_COMPATIBLE -> OpenAiCompatibleClient.resolveOpenAiEndpoint(baseUrl)
                            AiWireProtocol.ANTHROPIC_MESSAGES -> OpenAiCompatibleClient.resolveAnthropicEndpoint(baseUrl)
                        }
                    } else {
                        ""
                    }

                    OutlinedTextField(
                        value = baseUrl,
                        onValueChange = {
                            baseUrl = it
                            onClearTestState()
                        },
                        label = { Text("Base URL (Đường dẫn API)") },
                        placeholder = { Text(selectedPreset.defaultBaseUrl) },
                        supportingText = {
                            if (resolvedPreview.isNotBlank()) {
                                Text("Endpoint gọi: $resolvedPreview")
                            } else {
                                Text("Ví dụ: https://api.openai.com/v1 hoặc http://192.168.1.10:11434/v1")
                            }
                        },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("ai_provider_base_url_input")
                    )

                    OutlinedTextField(
                        value = modelId,
                        onValueChange = {
                            modelId = it
                            onClearTestState()
                        },
                        label = { Text("Tên Model (Model ID)") },
                        placeholder = { Text(selectedPreset.defaultModel) },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("ai_provider_model_input")
                    )

                    if (selectedPreset.suggestedModels.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "Gợi ý model nhanh:",
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                selectedPreset.suggestedModels.forEach { suggested ->
                                    FilterChip(
                                        selected = modelId.trim() == suggested,
                                        onClick = {
                                            modelId = suggested
                                            onClearTestState()
                                        },
                                        label = { Text(suggested) },
                                        modifier = Modifier.testTag("ai_model_chip_$suggested")
                                    )
                                }
                            }
                        }
                    }

                    OutlinedTextField(
                        value = apiKey,
                        onValueChange = {
                            apiKey = it
                            onClearTestState()
                        },
                        label = {
                            Text(
                                if (selectedPreset.requiresApiKey) {
                                    "API Key (Bắt buộc)"
                                } else {
                                    "API Key (Tùy chọn với máy chủ nội bộ)"
                                }
                            )
                        },
                        placeholder = { Text("Dán API Key của nhà cung cấp…") },
                        singleLine = true,
                        visualTransformation = if (showApiKey) {
                            VisualTransformation.None
                        } else {
                            PasswordVisualTransformation()
                        },
                        trailingIcon = {
                            IconButton(
                                onClick = { showApiKey = !showApiKey },
                                modifier = Modifier
                                    .size(48.dp)
                                    .testTag("ai_provider_toggle_key_visibility")
                            ) {
                                Icon(
                                    imageVector = if (showApiKey) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                    contentDescription = if (showApiKey) "Ẩn API Key" else "Hiện API Key"
                                )
                            }
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("ai_provider_api_key_input")
                    )

                    // Tùy chọn mở rộng: Custom HTTP Header cho gateway / proxy OpenAI-Compatible
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp)
                                    .clickable { showAdvancedHeader = !showAdvancedHeader }
                                    .testTag("ai_provider_toggle_advanced_header"),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        imageVector = Icons.Filled.Tune,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = "Header HTTP tùy chỉnh (Proxy / Gateway)",
                                        style = MaterialTheme.typography.titleSmall
                                    )
                                }
                                Icon(
                                    imageVector = if (showAdvancedHeader) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                                    contentDescription = if (showAdvancedHeader) "Thu gọn" else "Mở rộng"
                                )
                            }

                            AnimatedVisibility(visible = showAdvancedHeader) {
                                Column(
                                    modifier = Modifier.padding(top = 6.dp, bottom = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    OutlinedTextField(
                                        value = customHeaderName,
                                        onValueChange = { customHeaderName = it },
                                        label = { Text("Tên Header (ví dụ: api-key hoặc X-API-Key)") },
                                        singleLine = true,
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("ai_provider_custom_header_name")
                                    )
                                    OutlinedTextField(
                                        value = customHeaderValue,
                                        onValueChange = { customHeaderValue = it },
                                        label = { Text("Giá trị Header") },
                                        singleLine = true,
                                        visualTransformation = PasswordVisualTransformation(),
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("ai_provider_custom_header_value")
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Kết quả kiểm tra kết nối
            when (connectionTestState) {
                is AiConnectionTestState.Testing -> {
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                            Text(
                                text = "Đang kiểm tra kết nối tới ${selectedPreset.shortName}…",
                                style = MaterialTheme.typography.bodyMedium
                            )
                        }
                    }
                }

                is AiConnectionTestState.Success -> {
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("ai_provider_test_success_card")
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.CheckCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = connectionTestState.message,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Medium
                                )
                                Text(
                                    text = "Thời gian phản hồi: ${connectionTestState.latencyMs} ms",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }

                is AiConnectionTestState.Error -> {
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("ai_provider_test_error_card")
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Filled.ErrorOutline,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error
                            )
                            Text(
                                text = connectionTestState.message,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }

                AiConnectionTestState.Idle -> Unit
            }

            // Các nút hành động 1 cột lớn (>= 52dp)
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (selectedPreset != AiProviderPreset.BUILTIN_DEFAULT) {
                    OutlinedButton(
                        onClick = { onTestConnection(draftConfig) },
                        enabled = connectionTestState !is AiConnectionTestState.Testing,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .testTag("ai_provider_test_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Filled.WifiTethering,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Kiểm tra kết nối API")
                    }
                }

                Button(
                    onClick = { onSaveConfig(draftConfig) },
                    enabled = connectionTestState !is AiConnectionTestState.Testing,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 54.dp)
                        .testTag("ai_provider_save_btn")
                ) {
                    Icon(
                        imageVector = Icons.Filled.Save,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        if (selectedPreset == AiProviderPreset.BUILTIN_DEFAULT) {
                            "Dùng AI mặc định của ứng dụng"
                        } else {
                            "Lưu cấu hình AI"
                        }
                    )
                }

                if (currentConfig.isExternalActive) {
                    TextButton(
                        onClick = {
                            selectedPreset = AiProviderPreset.BUILTIN_DEFAULT
                            baseUrl = ""
                            modelId = ""
                            apiKey = ""
                            customHeaderName = ""
                            customHeaderValue = ""
                            onResetToDefault()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .testTag("ai_provider_reset_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Filled.DeleteOutline,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Xóa API Key & quay về mặc định",
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            }

            // Ghi chú bảo mật ngắn gọn, dễ hiểu
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.Lock,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = "API Key được mã hóa và lưu riêng trên thiết bị này, không đồng bộ lên sổ gia phả chung. Cấu hình sẽ áp dụng ngay cho cả Trợ lý Hỏi AI và tính năng Phân tích gia phả từ văn bản.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}
