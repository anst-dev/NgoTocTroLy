package com.example.data.auth

import android.app.Activity
import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.firestore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

enum class ClanUserRole(val firestoreValue: String) {
    MEMBER("MEMBER"),
    ADMIN_ELDER("ADMIN_ELDER");

    companion object {
        fun fromFirestore(value: String?): ClanUserRole =
            entries.firstOrNull { it.firestoreValue == value } ?: MEMBER
    }
}

data class ClanAuthState(
    val isFirebaseConfigured: Boolean = false,
    val isSignedIn: Boolean = false,
    val uid: String? = null,
    val email: String? = null,
    val displayName: String? = null,
    val role: ClanUserRole = ClanUserRole.MEMBER,
    val isBusy: Boolean = false,
    val errorMessage: String? = null
) {
    val isAdminElder: Boolean get() = role == ClanUserRole.ADMIN_ELDER
}

interface ClanAuthRepository {
    val authState: StateFlow<ClanAuthState>

    suspend fun signInWithGoogle(activity: Activity): Result<ClanAuthState>
    suspend fun signInWithEmailPassword(email: String, password: String): Result<ClanAuthState>
    suspend fun registerWithEmailPassword(
        email: String,
        password: String,
        displayName: String
    ): Result<ClanAuthState>
    suspend fun signOut()
    fun clearError()
}

class NoOpClanAuthRepository : ClanAuthRepository {
    private val _authState = MutableStateFlow(
        ClanAuthState(
            isFirebaseConfigured = false,
            isSignedIn = false,
            role = ClanUserRole.ADMIN_ELDER
        )
    )
    override val authState: StateFlow<ClanAuthState> = _authState.asStateFlow()

    override suspend fun signInWithGoogle(activity: Activity): Result<ClanAuthState> =
        Result.failure(IllegalStateException("Chưa cấu hình google-services.json cho Firebase."))

    override suspend fun signInWithEmailPassword(email: String, password: String): Result<ClanAuthState> =
        Result.failure(IllegalStateException("Chưa cấu hình google-services.json cho Firebase."))

    override suspend fun registerWithEmailPassword(
        email: String,
        password: String,
        displayName: String
    ): Result<ClanAuthState> =
        Result.failure(IllegalStateException("Chưa cấu hình google-services.json cho Firebase."))

    override suspend fun signOut() = Unit
    override fun clearError() {
        _authState.value = _authState.value.copy(errorMessage = null)
    }
}

class FirebaseClanAuthRepository(
    private val appContext: Context
) : ClanAuthRepository {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val isConfigured: Boolean = runCatching {
        FirebaseApp.getApps(appContext).isNotEmpty()
    }.getOrDefault(false)

    private val auth: FirebaseAuth? = if (isConfigured) runCatching { Firebase.auth }.getOrNull() else null
    private val firestore: FirebaseFirestore? = if (isConfigured) runCatching { Firebase.firestore }.getOrNull() else null

    private val _authState = MutableStateFlow(
        ClanAuthState(
            isFirebaseConfigured = isConfigured,
            isSignedIn = auth?.currentUser != null,
            uid = auth?.currentUser?.uid,
            email = auth?.currentUser?.email,
            displayName = auth?.currentUser?.displayName
        )
    )
    override val authState: StateFlow<ClanAuthState> = _authState.asStateFlow()

    init {
        auth?.addAuthStateListener { firebaseAuth ->
            val user = firebaseAuth.currentUser
            if (user == null) {
                _authState.value = ClanAuthState(
                    isFirebaseConfigured = isConfigured,
                    isSignedIn = false
                )
            } else {
                scope.launch {
                    syncUserDocument(user)
                }
            }
        }
    }

    override suspend fun signInWithGoogle(activity: Activity): Result<ClanAuthState> {
        val firebaseAuth = auth ?: return Result.failure(
            IllegalStateException("Firebase chưa được kích hoạt (thiếu google-services.json).")
        )

        val webClientIdRes = appContext.resources.getIdentifier(
            "default_web_client_id",
            "string",
            appContext.packageName
        )
        if (webClientIdRes == 0) {
            val err = "Chưa có default_web_client_id. Hãy bật Google Sign-In trên Firebase Console và tải lại google-services.json."
            _authState.value = _authState.value.copy(errorMessage = err)
            return Result.failure(IllegalStateException(err))
        }
        val webClientId = appContext.getString(webClientIdRes)

        return runCatching {
            _authState.value = _authState.value.copy(isBusy = true, errorMessage = null)
            val googleIdOption = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(webClientId)
                .setAutoSelectEnabled(false)
                .build()

            val request = GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build()

            val credentialManager = CredentialManager.create(activity)
            val result = credentialManager.getCredential(
                request = request,
                context = activity
            )
            val customCred = result.credential as? CustomCredential
                ?: throw IllegalStateException("Không nhận được thông tin đăng nhập Google.")

            if (customCred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                throw IllegalStateException("Loại thông tin đăng nhập không phải Google ID Token.")
            }

            val googleIdTokenCredential = GoogleIdTokenCredential.createFrom(customCred.data)
            val firebaseCred = GoogleAuthProvider.getCredential(googleIdTokenCredential.idToken, null)
            val authResult = firebaseAuth.signInWithCredential(firebaseCred).await()
            val user = authResult.user ?: throw IllegalStateException("Đăng nhập thành công nhưng không có thông tin người dùng.")
            syncUserDocument(user)
        }.onFailure { err ->
            _authState.value = _authState.value.copy(
                isBusy = false,
                errorMessage = err.localizedMessage ?: "Không thể đăng nhập Google lúc này."
            )
        }
    }

    override suspend fun signInWithEmailPassword(email: String, password: String): Result<ClanAuthState> {
        val firebaseAuth = auth ?: return Result.failure(
            IllegalStateException("Firebase chưa được kích hoạt.")
        )
        return runCatching {
            _authState.value = _authState.value.copy(isBusy = true, errorMessage = null)
            val authResult = firebaseAuth.signInWithEmailAndPassword(email.trim(), password).await()
            val user = authResult.user ?: throw IllegalStateException("Đăng nhập thất bại.")
            syncUserDocument(user)
        }.onFailure { err ->
            _authState.value = _authState.value.copy(
                isBusy = false,
                errorMessage = err.localizedMessage ?: "Sai email hoặc mật khẩu."
            )
        }
    }

    override suspend fun registerWithEmailPassword(
        email: String,
        password: String,
        displayName: String
    ): Result<ClanAuthState> {
        val firebaseAuth = auth ?: return Result.failure(
            IllegalStateException("Firebase chưa được kích hoạt.")
        )
        return runCatching {
            _authState.value = _authState.value.copy(isBusy = true, errorMessage = null)
            val authResult = firebaseAuth.createUserWithEmailAndPassword(email.trim(), password).await()
            val user = authResult.user ?: throw IllegalStateException("Đăng ký thất bại.")
            syncUserDocument(user, fallbackDisplayName = displayName.trim())
        }.onFailure { err ->
            _authState.value = _authState.value.copy(
                isBusy = false,
                errorMessage = err.localizedMessage ?: "Không thể tạo tài khoản mới."
            )
        }
    }

    override suspend fun signOut() {
        runCatching { auth?.signOut() }
        _authState.value = ClanAuthState(
            isFirebaseConfigured = isConfigured,
            isSignedIn = false
        )
    }

    override fun clearError() {
        _authState.value = _authState.value.copy(errorMessage = null)
    }

    private suspend fun syncUserDocument(
        user: FirebaseUser,
        fallbackDisplayName: String? = null
    ): ClanAuthState {
        val db = firestore
        var resolvedRole = ClanUserRole.MEMBER
        val resolvedName = user.displayName?.takeIf { it.isNotBlank() }
            ?: fallbackDisplayName?.takeIf { it.isNotBlank() }
            ?: user.email?.substringBefore("@")
            ?: "Thành viên Họ Ngô"

        if (db != null) {
            runCatching {
                val docRef = db.collection("users").document(user.uid)
                val snap = docRef.get().await()
                if (!snap.exists()) {
                    docRef.set(
                        mapOf(
                            "uid" to user.uid,
                            "email" to (user.email ?: ""),
                            "display_name" to resolvedName,
                            "role" to ClanUserRole.MEMBER.firestoreValue,
                            "linked_member_id" to "",
                            "updated_at" to System.currentTimeMillis()
                        )
                    ).await()
                } else {
                    resolvedRole = ClanUserRole.fromFirestore(snap.getString("role"))
                    docRef.set(
                        mapOf(
                            "display_name" to (snap.getString("display_name")?.takeIf { it.isNotBlank() } ?: resolvedName),
                            "updated_at" to System.currentTimeMillis()
                        ),
                        SetOptions.merge()
                    ).await()
                }
            }
        }

        val updated = ClanAuthState(
            isFirebaseConfigured = isConfigured,
            isSignedIn = true,
            uid = user.uid,
            email = user.email,
            displayName = resolvedName,
            role = resolvedRole,
            isBusy = false,
            errorMessage = null
        )
        _authState.value = updated
        return updated
    }
}
