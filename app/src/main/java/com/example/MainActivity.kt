package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.ai.PlaceholderClanAiRepository
import com.example.data.local.NgoTocDatabase
import com.example.data.repository.LocalRoomClanRepository
import com.example.platform.VietnameseTtsManager
import com.example.platform.VoiceRecorderManager
import com.example.ui.NgoTocAppShell
import com.example.ui.chat.ChatViewModel
import com.example.ui.theme.NgoTocTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val database = NgoTocDatabase.getInstance(applicationContext)
        val clanRepository = LocalRoomClanRepository(database.ngoTocDao())
        val aiRepository = PlaceholderClanAiRepository(clanRepository)
        val voiceRecorderManager = VoiceRecorderManager(applicationContext)
        val ttsManager = VietnameseTtsManager(applicationContext)

        val factory = ChatViewModel.Factory(
            clanRepository = clanRepository,
            aiRepository = aiRepository,
            voiceRecorderManager = voiceRecorderManager,
            ttsManager = ttsManager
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
