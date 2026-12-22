package com.example.ui

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.AccountTree
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.TempleBuddhist
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material.icons.outlined.AccountTree
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Contacts
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.domain.model.AppUiMode
import com.example.ui.chat.AppTab
import com.example.ui.chat.ChatPaneContent
import com.example.ui.chat.ChatViewModel
import com.example.ui.chat.SeniorTab
import com.example.ui.chat.components.ProfileAdminSheet
import com.example.ui.directory.ClanDirectoryScreen
import com.example.ui.genealogy.AiGenealogyImportSheet
import com.example.ui.genealogy.PhoneContactLinkSheet
import com.example.ui.senior.SeniorContactsScreen
import com.example.ui.senior.SeniorMemorialsScreen
import com.example.ui.settings.AiProviderConfigSheet
import com.example.ui.tree.FamilyTreeScreen

private data class NavTabSpec(
    val tab: AppTab,
    val labelRes: Int,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val testTag: String
)

private data class SeniorNavTabSpec(
    val tab: SeniorTab,
    val labelRes: Int,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val testTag: String
)

private val APP_TABS = listOf(
    NavTabSpec(
        tab = AppTab.TREE,
        labelRes = R.string.nav_tab_tree,
        selectedIcon = Icons.Filled.AccountTree,
        unselectedIcon = Icons.Outlined.AccountTree,
        testTag = "nav_tab_tree"
    ),
    NavTabSpec(
        tab = AppTab.CHAT,
        labelRes = R.string.nav_tab_chat,
        selectedIcon = Icons.Filled.ChatBubble,
        unselectedIcon = Icons.Outlined.ChatBubbleOutline,
        testTag = "nav_tab_chat"
    ),
    NavTabSpec(
        tab = AppTab.DIRECTORY,
        labelRes = R.string.nav_tab_directory,
        selectedIcon = Icons.Filled.Dashboard,
        unselectedIcon = Icons.Outlined.Dashboard,
        testTag = "nav_tab_directory"
    )
)

private val SENIOR_TABS = listOf(
    SeniorNavTabSpec(
        tab = SeniorTab.TREE,
        labelRes = R.string.senior_tab_tree,
        selectedIcon = Icons.Filled.AccountTree,
        unselectedIcon = Icons.Outlined.AccountTree,
        testTag = "senior_nav_tree"
    ),
    SeniorNavTabSpec(
        tab = SeniorTab.MEMORIALS,
        labelRes = R.string.senior_tab_memorials,
        selectedIcon = Icons.Filled.CalendarMonth,
        unselectedIcon = Icons.Outlined.CalendarMonth,
        testTag = "senior_nav_memorials"
    ),
    SeniorNavTabSpec(
        tab = SeniorTab.ASSISTANT,
        labelRes = R.string.senior_tab_assistant,
        selectedIcon = Icons.Filled.ChatBubble,
        unselectedIcon = Icons.Outlined.ChatBubbleOutline,
        testTag = "senior_nav_assistant"
    )
)

@Composable
fun NgoTocAppShell(
    viewModel: ChatViewModel,
    modifier: Modifier = Modifier
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val activity = LocalContext.current as? Activity
    val isSeniorMode = uiState.uiMode == AppUiMode.SENIOR

    BackHandler(enabled = isSeniorMode && uiState.selectedSeniorTab != SeniorTab.TREE) {
        viewModel.selectSeniorTab(SeniorTab.TREE)
    }
    BackHandler(enabled = !isSeniorMode && uiState.selectedTab != AppTab.TREE) {
        viewModel.selectTab(AppTab.TREE)
    }

    LaunchedEffect(uiState.bannerErrorMessage) {
        val msg = uiState.bannerErrorMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearBannerError()
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val useNavRail = maxWidth >= 680.dp

        Scaffold(
            modifier = Modifier.fillMaxSize(),
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            topBar = {
                SharedNgoTocTopBar(
                    uiMode = uiState.uiMode,
                    selectedSeniorTab = uiState.selectedSeniorTab,
                    selectedTab = uiState.selectedTab,
                    activeMemberName = uiState.activeMember?.fullName,
                    isTtsEnabled = uiState.isTtsAutoReadEnabled,
                    onToggleTts = viewModel::toggleTtsAutoRead,
                    onOpenProfile = { viewModel.setProfileSheetVisible(true) }
                )
            },
            bottomBar = {
                if (!useNavRail) {
                    NavigationBar(
                        containerColor = MaterialTheme.colorScheme.surface,
                        windowInsets = WindowInsets.navigationBars,
                        tonalElevation = 4.dp,
                        modifier = Modifier.testTag("main_navigation_bar")
                    ) {
                        if (isSeniorMode) {
                            SENIOR_TABS.forEach { spec ->
                                val selected = uiState.selectedSeniorTab == spec.tab
                                NavigationBarItem(
                                    selected = selected,
                                    onClick = { viewModel.selectSeniorTab(spec.tab) },
                                    icon = {
                                        Icon(
                                            imageVector = if (selected) spec.selectedIcon else spec.unselectedIcon,
                                            contentDescription = stringResource(spec.labelRes)
                                        )
                                    },
                                    label = {
                                        Text(
                                            text = stringResource(spec.labelRes),
                                            style = MaterialTheme.typography.labelMedium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = MaterialTheme.colorScheme.primary,
                                        selectedTextColor = MaterialTheme.colorScheme.primary,
                                        indicatorColor = MaterialTheme.colorScheme.primaryContainer
                                    ),
                                    modifier = Modifier.testTag(spec.testTag)
                                )
                            }
                        } else {
                            APP_TABS.forEach { spec ->
                                val selected = uiState.selectedTab == spec.tab
                                NavigationBarItem(
                                    selected = selected,
                                    onClick = { viewModel.selectTab(spec.tab) },
                                    icon = {
                                        Icon(
                                            imageVector = if (selected) spec.selectedIcon else spec.unselectedIcon,
                                            contentDescription = stringResource(spec.labelRes)
                                        )
                                    },
                                    label = {
                                        Text(
                                            text = stringResource(spec.labelRes),
                                            style = MaterialTheme.typography.labelMedium,
                                            maxLines = 1
                                        )
                                    },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = MaterialTheme.colorScheme.primary,
                                        selectedTextColor = MaterialTheme.colorScheme.primary,
                                        indicatorColor = MaterialTheme.colorScheme.primaryContainer
                                    ),
                                    modifier = Modifier.testTag(spec.testTag)
                                )
                            }
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (useNavRail) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.surface,
                        modifier = Modifier
                            .fillMaxHeight()
                            .testTag("main_navigation_rail")
                    ) {
                        if (isSeniorMode) {
                            SENIOR_TABS.forEach { spec ->
                                val selected = uiState.selectedSeniorTab == spec.tab
                                NavigationRailItem(
                                    selected = selected,
                                    onClick = { viewModel.selectSeniorTab(spec.tab) },
                                    icon = {
                                        Icon(
                                            imageVector = if (selected) spec.selectedIcon else spec.unselectedIcon,
                                            contentDescription = stringResource(spec.labelRes)
                                        )
                                    },
                                    label = { Text(stringResource(spec.labelRes)) },
                                    modifier = Modifier.testTag(spec.testTag)
                                )
                            }
                        } else {
                            APP_TABS.forEach { spec ->
                                val selected = uiState.selectedTab == spec.tab
                                NavigationRailItem(
                                    selected = selected,
                                    onClick = { viewModel.selectTab(spec.tab) },
                                    icon = {
                                        Icon(
                                            imageVector = if (selected) spec.selectedIcon else spec.unselectedIcon,
                                            contentDescription = stringResource(spec.labelRes)
                                        )
                                    },
                                    label = { Text(stringResource(spec.labelRes)) },
                                    modifier = Modifier.testTag(spec.testTag)
                                )
                            }
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    if (isSeniorMode) {
                        when (uiState.selectedSeniorTab) {
                            SeniorTab.TREE, SeniorTab.CONTACTS -> FamilyTreeScreen(
                                members = uiState.allMembers,
                                relationships = uiState.relationships,
                                activeMember = uiState.activeMember,
                                isSeniorMode = true,
                                hideDeceased = uiState.hideDeceasedInContacts,
                                selectedLineageFilter = uiState.selectedLineageFilter,
                                onSelectLineageFilter = viewModel::setLineageFilter,
                                onToggleHideDeceased = viewModel::toggleHideDeceasedInContacts,
                                onOpenAiGenealogyImport = { viewModel.setAiGenealogySheetVisible(true) },
                                onOpenPhoneContactLinker = { viewModel.setPhoneContactLinkSheetVisible(true) },
                                onUpdateMemberContact = viewModel::updateMemberContactInfo,
                                onSelectAsActiveMember = viewModel::selectActiveMember,
                                onAskAiAboutMember = { member ->
                                    viewModel.selectSeniorTab(SeniorTab.ASSISTANT)
                                    viewModel.sendTextQuery("Tìm ${member.fullName}")
                                },
                                onAddMemberDirectly = viewModel::addMemberDirectly
                            )

                            SeniorTab.MEMORIALS -> SeniorMemorialsScreen(
                                upcomingMemorials = uiState.upcomingMemorials,
                                selectedLineageFilter = uiState.selectedLineageFilter,
                                speakingMessageId = uiState.speakingMessageId,
                                onSelectLineageFilter = viewModel::setLineageFilter,
                                onToggleSpeak = viewModel::toggleSpeakMessage,
                                onOpenAiGenealogyImport = { viewModel.setAiGenealogySheetVisible(true) }
                            )

                            SeniorTab.ASSISTANT -> ChatPaneContent(
                                viewModel = viewModel,
                                snackbarHostState = snackbarHostState,
                                applyBottomNavBarPadding = useNavRail
                            )
                        }
                    } else {
                        when (uiState.selectedTab) {
                            AppTab.TREE -> FamilyTreeScreen(
                                members = uiState.allMembers,
                                relationships = uiState.relationships,
                                activeMember = uiState.activeMember,
                                isSeniorMode = false,
                                hideDeceased = uiState.hideDeceasedInContacts,
                                selectedLineageFilter = uiState.selectedLineageFilter,
                                onSelectLineageFilter = viewModel::setLineageFilter,
                                onToggleHideDeceased = viewModel::toggleHideDeceasedInContacts,
                                onOpenAiGenealogyImport = { viewModel.setAiGenealogySheetVisible(true) },
                                onOpenPhoneContactLinker = { viewModel.setPhoneContactLinkSheetVisible(true) },
                                onUpdateMemberContact = viewModel::updateMemberContactInfo,
                                onSelectAsActiveMember = viewModel::selectActiveMember,
                                onAskAiAboutMember = { member ->
                                    viewModel.askAiFromOtherTab("Tìm ${member.fullName}")
                                },
                                onAddMemberDirectly = viewModel::addMemberDirectly
                            )

                            AppTab.CHAT -> ChatPaneContent(
                                viewModel = viewModel,
                                snackbarHostState = snackbarHostState,
                                applyBottomNavBarPadding = useNavRail
                            )

                            AppTab.DIRECTORY -> ClanDirectoryScreen(
                                upcomingMemorials = uiState.upcomingMemorials,
                                tetSchedules = uiState.tetSchedules,
                                allMembers = uiState.allMembers,
                                relationships = uiState.relationships,
                                supportRequests = uiState.supportRequests,
                                knowledgeItems = uiState.knowledgeItems,
                                activeMember = uiState.activeMember,
                                isAdminOrElder = uiState.isAdminOrElder,
                                hideDeceasedInContacts = uiState.hideDeceasedInContacts,
                                selectedLineageFilter = uiState.selectedLineageFilter,
                                speakingMessageId = uiState.speakingMessageId,
                                onSelectLineageFilter = viewModel::setLineageFilter,
                                onOpenAiGenealogyImport = { viewModel.setAiGenealogySheetVisible(true) },
                                onOpenPhoneContactLinker = { viewModel.setPhoneContactLinkSheetVisible(true) },
                                onOpenSettings = { viewModel.setProfileSheetVisible(true) },
                                onUpdateMemberContact = viewModel::updateMemberContactInfo,
                                onTetRsvpSelected = viewModel::updateTetRsvpDirect,
                                onCreateTetSchedule = viewModel::createTetScheduleDirectly,
                                onToggleSupportResolved = viewModel::toggleSupportResolvedDirect,
                                onCreateSupportRequest = viewModel::createSupportRequestDirectly,
                                onToggleSpeak = viewModel::toggleSpeakMessage
                            )
                        }
                    }
                }
            }
        }
    }

    if (uiState.showProfileSheet) {
        ProfileAdminSheet(
            activeMember = uiState.activeMember,
            allMembers = uiState.allMembers,
            uiMode = uiState.uiMode,
            hideDeceasedInContacts = uiState.hideDeceasedInContacts,
            largeTextMode = uiState.largeTextMode,
            isAdminOrElder = uiState.isAdminOrElder,
            knowledgeCount = uiState.knowledgeCount,
            authState = uiState.authState,
            isCloudGeminiConnected = uiState.isCloudGeminiConnected,
            externalAiConfig = uiState.externalAiConfig,
            onSelectUiMode = viewModel::setUiMode,
            onToggleHideDeceased = viewModel::toggleHideDeceasedInContacts,
            onOpenAiGenealogyImport = { viewModel.setAiGenealogySheetVisible(true) },
            onOpenPhoneContactLinker = { viewModel.setPhoneContactLinkSheetVisible(true) },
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
                if (isSeniorMode) {
                    viewModel.selectSeniorTab(SeniorTab.ASSISTANT)
                    viewModel.sendTextQuery(prompt)
                } else {
                    viewModel.askAiFromOtherTab(prompt)
                }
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

    if (uiState.showAiGenealogySheet) {
        AiGenealogyImportSheet(
            state = uiState.aiGenealogyState,
            activeModelLabel = if (uiState.externalAiConfig.isExternalActive) {
                uiState.externalAiConfig.statusLabel
            } else if (uiState.isCloudGeminiConnected) {
                "Firebase Gemini"
            } else {
                "Phân tích cục bộ (Mặc định)"
            },
            onOpenAiProviderSettings = {
                viewModel.setAiGenealogySheetVisible(false)
                viewModel.setAiProviderSheetVisible(true)
            },
            onAnalyzeText = viewModel::analyzeGenealogyFreeText,
            onToggleSuggestion = viewModel::toggleAiGenealogySuggestion,
            onChangeSuggestionSide = viewModel::updateAiGenealogySuggestionSide,
            onEditSuggestion = viewModel::updateAiGenealogySuggestion,
            onCommitSelected = viewModel::commitSelectedAiGenealogySuggestions,
            onReset = viewModel::resetAiGenealogyState,
            onDismiss = { viewModel.setAiGenealogySheetVisible(false) }
        )
    }

    if (uiState.showPhoneContactLinkSheet) {
        PhoneContactLinkSheet(
            allMembers = uiState.allMembers,
            activeMember = uiState.activeMember,
            onConfirmLinkContact = viewModel::linkPhoneContactToFamilyTree,
            onDismiss = { viewModel.setPhoneContactLinkSheetVisible(false) }
        )
    }
}

@Composable
private fun SharedNgoTocTopBar(
    uiMode: AppUiMode,
    selectedSeniorTab: SeniorTab,
    selectedTab: AppTab,
    activeMemberName: String?,
    isTtsEnabled: Boolean,
    onToggleTts: () -> Unit,
    onOpenProfile: () -> Unit
) {
    val titleText = if (uiMode == AppUiMode.SENIOR) {
        when (selectedSeniorTab) {
            SeniorTab.TREE, SeniorTab.CONTACTS -> "Cây Gia Phả & Danh Bạ"
            SeniorTab.MEMORIALS -> "Ngày Giỗ Tổ Tiên"
            SeniorTab.ASSISTANT -> "Trợ lý Ngô Tộc AI"
        }
    } else {
        when (selectedTab) {
            AppTab.TREE -> stringResource(R.string.tree_title)
            AppTab.CHAT -> stringResource(R.string.app_name)
            AppTab.DIRECTORY -> "Tiện ích Chi họ Ngô"
        }
    }

    val subtitleText = if (uiMode == AppUiMode.SENIOR) {
        activeMemberName?.let { "Chào $it • Bản Người Cao Tuổi" } ?: "Bản Người Cao Tuổi (1 cột)"
    } else {
        activeMemberName?.let { "Xin chào, $it" } ?: stringResource(R.string.app_subtitle)
    }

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
                    text = titleText,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = subtitleText,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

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
