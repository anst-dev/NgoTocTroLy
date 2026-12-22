package com.example

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.ai.AiRepository
import com.example.data.ai.DynamicProviderAiRepository
import com.example.data.ai.FirebaseGeminiAiRepository
import com.example.data.ai.GenealogyTextAnalyzer
import com.example.data.ai.OpenAiCompatibleClient
import com.example.data.ai.PlaceholderClanAiRepository
import com.example.data.ai.SecurePrefsAiProviderConfigStore
import com.example.data.ai.SharedPrefsAiUsageGuard
import com.example.data.auth.ClanAuthRepository
import com.example.data.auth.FirebaseClanAuthRepository
import com.example.data.auth.NoOpClanAuthRepository
import com.example.data.local.NgoTocDatabase
import com.example.data.local.SharedPrefsUserPreferencesStore
import com.example.data.repository.ClanRepository
import com.example.data.repository.FirestoreSyncedClanRepository
import com.example.data.repository.LocalRoomClanRepository
import com.example.domain.model.AppUiMode
import com.example.platform.VietnameseTtsManager
import com.example.platform.VoiceRecorderManager
import com.example.ui.NgoTocAppShell
import com.example.ui.chat.ChatViewModel
import com.example.ui.theme.NgoTocTheme
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory

private const val APP_CHECK_TAG = "AppCheckInit"
private const val DEBUG_TOKEN_EXTRA = "FIREBASE_APPCHECK_DEBUG_TOKEN"
private const val DEBUG_STORE_PREFIX = "com.google.firebase.appcheck.debug.store."
private const val DEBUG_SECRET_KEY = "com.google.firebase.appcheck.debug.DEBUG_SECRET"

fun configureAppCheck(context: Context, intent: Intent?) {
    try {
        if (FirebaseApp.getApps(context).isEmpty()) {
            FirebaseApp.initializeApp(context)
        }
        if (FirebaseApp.getApps(context).isEmpty()) {
            Log.w(APP_CHECK_TAG, "FirebaseApp chưa được cấu hình (thiếu google-services.json).")
            return
        }

        if (BuildConfig.DEBUG) {
            val debugToken = intent?.getStringExtra(DEBUG_TOKEN_EXTRA)
            if (!debugToken.isNullOrEmpty()) {
                val persistenceKey = FirebaseApp.getInstance().persistenceKey
                val prefs = context.getSharedPreferences(
                    "$DEBUG_STORE_PREFIX$persistenceKey",
                    Context.MODE_PRIVATE
                )
                // Bắt buộc dùng commit() đồng bộ trước khi cài DebugAppCheckProviderFactory
                prefs.edit()
                    .putString(DEBUG_SECRET_KEY, debugToken)
                    .commit()
                Log.d(APP_CHECK_TAG, "App Check debug secret configured successfully.")
            } else {
                Log.w(APP_CHECK_TAG, "No debug token found in Intent extra.")
            }
            FirebaseAppCheck.getInstance().installAppCheckProviderFactory(
                DebugAppCheckProviderFactory.getInstance()
            )
            Log.d(APP_CHECK_TAG, "DebugAppCheckProviderFactory installed.")
        } else {
            FirebaseAppCheck.getInstance().installAppCheckProviderFactory(
                PlayIntegrityAppCheckProviderFactory.getInstance()
            )
            Log.d(APP_CHECK_TAG, "PlayIntegrityAppCheckProviderFactory installed.")
        }
    } catch (e: Exception) {
        Log.e(APP_CHECK_TAG, "Failed to initialize Firebase App Check", e)
    }
}

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Bước 1: Khởi tạo Firebase App Check với launch intent trước mọi ViewModel / UI / Firebase call
        configureAppCheck(this, intent)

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
        val aiConfigStore = SecurePrefsAiProviderConfigStore(applicationContext)
        val externalAiClient = OpenAiCompatibleClient()
        val baseAiRepository: AiRepository = if (isFirebaseReady) {
            FirebaseGeminiAiRepository(
                clanRepository = clanRepository,
                usageGuard = SharedPrefsAiUsageGuard(applicationContext)
            )
        } else {
            PlaceholderClanAiRepository(clanRepository)
        }
        val aiRepository: AiRepository = DynamicProviderAiRepository(
            delegate = baseAiRepository,
            clanRepository = clanRepository,
            configStore = aiConfigStore,
            client = externalAiClient
        )
        val genealogyTextAnalyzer = GenealogyTextAnalyzer(
            isFirebaseReady = isFirebaseReady,
            configStore = aiConfigStore,
            externalClient = externalAiClient
        )

        val voiceRecorderManager = VoiceRecorderManager(applicationContext)
        val ttsManager = VietnameseTtsManager(applicationContext)

        val userPrefs = SharedPrefsUserPreferencesStore(applicationContext)

        val factory = ChatViewModel.Factory(
            clanRepository = clanRepository,
            aiRepository = aiRepository,
            voiceRecorderManager = voiceRecorderManager,
            ttsManager = ttsManager,
            authRepository = authRepository,
            aiConfigStore = aiConfigStore,
            externalAiClient = externalAiClient,
            genealogyTextAnalyzer = genealogyTextAnalyzer,
            userPrefs = userPrefs
        )
        val chatViewModel = ViewModelProvider(this, factory)[ChatViewModel::class.java]

        setContent {
            val uiState by chatViewModel.uiState.collectAsStateWithLifecycle()
            val effectiveLargeText = uiState.largeTextMode || uiState.uiMode == AppUiMode.SENIOR
            NgoTocTheme(largeTextMode = effectiveLargeText) {
                NgoTocAppShell(viewModel = chatViewModel)
            }
        }
    }
}
