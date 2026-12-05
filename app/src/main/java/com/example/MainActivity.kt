package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.ai.AiRepository
import com.example.data.ai.FirebaseGeminiAiRepository
import com.example.data.ai.PlaceholderClanAiRepository
import com.example.data.ai.SharedPrefsAiUsageGuard
import com.example.data.auth.ClanAuthRepository
import com.example.data.auth.FirebaseClanAuthRepository
import com.example.data.auth.NoOpClanAuthRepository
import com.example.data.local.NgoTocDatabase
import com.example.data.repository.ClanRepository
import com.example.data.repository.FirestoreSyncedClanRepository
import com.example.data.repository.LocalRoomClanRepository
import com.example.platform.VietnameseTtsManager
import com.example.platform.VoiceRecorderManager
import com.example.ui.NgoTocAppShell
import com.example.ui.chat.ChatViewModel
import com.example.ui.theme.NgoTocTheme
import com.google.firebase.FirebaseApp

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val isFirebaseReady = runCatching {
            FirebaseApp.getApps(applicationContext).isNotEmpty()
        }.getOrDefault(false)

        val database = NgoTocDatabase.getInstance(applicationContext)
        val clanRepository: ClanRepository = if (isFirebaseReady) {
            FirestoreSyncedClanRepository(database.ngoTocDao())
        } else {
            LocalRoomClanRepository(database.ngoTocDao())
        }
        val authRepository: ClanAuthRepository = if (isFirebaseReady) {
            FirebaseClanAuthRepository(applicationContext)
        } else {
            NoOpClanAuthRepository()
        }
        val aiRepository: AiRepository = if (isFirebaseReady) {
            FirebaseGeminiAiRepository(
                clanRepository = clanRepository,
                usageGuard = SharedPrefsAiUsageGuard(applicationContext)
            )
        } else {
            PlaceholderClanAiRepository(clanRepository)
        }

        val voiceRecorderManager = VoiceRecorderManager(applicationContext)
        val ttsManager = VietnameseTtsManager(applicationContext)

        val factory = ChatViewModel.Factory(
            clanRepository = clanRepository,
            aiRepository = aiRepository,
            voiceRecorderManager = voiceRecorderManager,
            ttsManager = ttsManager,
            authRepository = authRepository
        )
        val chatViewModel = ViewModelProvider(this, factory)[ChatViewModel::class.java]

        setContent {
            val uiState by chatViewModel.uiState.collectAsStateWithLifecycle()
            NgoTocTheme(largeTextMode = uiState.largeTextMode) {
                NgoTocAppShell(viewModel = chatViewModel)
            }
        }
    }
}
