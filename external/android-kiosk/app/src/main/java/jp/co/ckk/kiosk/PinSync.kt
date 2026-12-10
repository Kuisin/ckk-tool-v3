package jp.co.ckk.kiosk

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

/**
 * PinSync — メンテナンス退出 PIN のサーバー同期。
 *
 * PIN は全端末共通で毎日 4:00 に自動更新される（system_settings kiosk.unlock_pin —
 * KD11 端末詳細で確認可能）。端末はそれを SharedPreferences に**保持**し、
 * 未同期（未リンク端末など）の間は BuildConfig.KIOSK_UNLOCK_PIN を使う。
 *
 * 同期の手順（v0.6.1+）:
 *   1. GET  /api/kiosk/unlock-pin（X-Kiosk-Pin-Ack: 1）→ { pin, rotatedAt }
 *   2. 保存（commit = 同期書き込み）し、**保存した値を読み直す**
 *   3. POST /api/kiosk/unlock-pin { rotatedAt, digest } — サーバーが現行値と
 *      一致を確かめたときだけ「この端末は受け取った」と記録する（KD11 に出る）
 * 送っただけで記録すると、応答が途中で切れた端末まで受け取ったことになり、
 * KD11 が端末の受け付けない PIN を出してしまう。
 *
 * 403（アテスト Cookie 12h の失効）なら**自分でアテステーションをやり直して**
 * 1 回だけ再試行する。以前はログイン画面の読み込みでしか更新されず、夜通し
 * 放置された端末は 4:00 の更新を朝まで取りこぼしていた。
 *
 * 同期タイミング: 起動 20 秒後 + 1 時間ごと + メンテナンスダイアログ表示時 +
 * サーバーの合図（WS unlock_pin_sync → KioskDevice.syncUnlockPin()）。
 */
object PinSync {

    private const val TAG = "KioskPin"
    private const val PREFS = "kiosk"
    private const val KEY_PIN = "unlock_pin"
    private const val KEY_ROTATED_AT = "unlock_pin_rotated_at"
    private const val FIRST_SYNC_DELAY_MS = 20_000L
    private const val SYNC_INTERVAL_MS = 60L * 60 * 1000
    private const val TIMEOUT_MS = 8_000

    /** サーバー（lib/unlock-pin-core.ts pinAckDigest）と 1 文字も違ってはいけない。 */
    private const val DIGEST_PREFIX = "ckk-kiosk-unlock-pin"

    private val handler = Handler(Looper.getMainLooper())
    private var scheduled = false
    private val running = AtomicBoolean(false)

    /** 現在有効な PIN（同期済みならサーバー値、未同期ならビルド時の既定値）。 */
    fun current(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_PIN, null) ?: BuildConfig.KIOSK_UNLOCK_PIN

    /** 定期同期を開始する（多重呼び出しは無視）。 */
    fun schedule(context: Context) {
        if (scheduled) return
        scheduled = true
        val app = context.applicationContext
        handler.postDelayed({ syncNow(app) }, FIRST_SYNC_DELAY_MS)
        handler.postDelayed(
            object : Runnable {
                override fun run() {
                    syncNow(app)
                    handler.postDelayed(this, SYNC_INTERVAL_MS)
                }
            },
            SYNC_INTERVAL_MS,
        )
    }

    /** 即時同期。同時に 2 本は走らせない。失敗は黙って保持値のまま。 */
    fun syncNow(context: Context) {
        val app = context.applicationContext
        if (!running.compareAndSet(false, true)) return
        Thread {
            try {
                var fetched = fetch()
                if (fetched is Fetch.Forbidden && Attestation.run(app)) {
                    fetched = fetch()
                }
                if (fetched is Fetch.Ok) storeAndAck(app, fetched.pin, fetched.rotatedAt)
            } catch (e: Exception) {
                Log.d(TAG, "pin sync skipped: ${e.message}")
            } finally {
                running.set(false)
            }
        }.start()
    }

    private sealed class Fetch {
        data class Ok(val pin: String, val rotatedAt: String) : Fetch()
        object Forbidden : Fetch()
        object Failed : Fetch()
    }

    private fun fetch(): Fetch {
        val conn = open("/api/kiosk/unlock-pin", "GET")
        conn.setRequestProperty("X-Kiosk-Pin-Ack", "1")
        try {
            return when (conn.responseCode) {
                200 -> {
                    val json = JSONObject(conn.inputStream.bufferedReader().readText())
                    val pin = json.optString("pin")
                    val rotatedAt = json.optString("rotatedAt")
                    if (pin.length in 4..8 && pin.all { it.isDigit() }) {
                        Fetch.Ok(pin, rotatedAt)
                    } else {
                        Fetch.Failed
                    }
                }
                403 -> Fetch.Forbidden
                else -> Fetch.Failed
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun storeAndAck(app: Context, pin: String, rotatedAt: String) {
        val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        // commit() = 書けたかどうかが返る。apply() だと ack の時点で未保存のことがある
        val saved = prefs.edit()
            .putString(KEY_PIN, pin)
            .putString(KEY_ROTATED_AT, rotatedAt)
            .commit()
        if (!saved) return
        // 「保存したつもり」ではなく、実際に保存されている値で ack を作る
        val stored = prefs.getString(KEY_PIN, null) ?: return
        if (rotatedAt.isEmpty()) return // 旧サーバー — ack の口が無い
        val body = JSONObject()
            .put("rotatedAt", rotatedAt)
            .put("digest", ackDigest(rotatedAt, stored))
            .toString()
        val conn = open("/api/kiosk/unlock-pin", "POST")
        try {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            Log.d(TAG, "pin ack -> $code")
            // 409 STALE = 受け取った直後に PIN が更新された。サーバーの合図で取り直す
        } finally {
            conn.disconnect()
        }
    }

    fun ackDigest(rotatedAt: String, pin: String): String {
        val bytes = MessageDigest.getInstance("SHA-256")
            .digest("$DIGEST_PREFIX\n$rotatedAt\n$pin".toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    internal fun open(path: String, method: String): HttpURLConnection {
        val conn = URL("${BuildConfig.BASE_URL}$path").openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = TIMEOUT_MS
        conn.readTimeout = TIMEOUT_MS
        conn.instanceFollowRedirects = false
        val cookies = CookieManager.getInstance().getCookie(BuildConfig.BASE_URL)
        if (!cookies.isNullOrEmpty()) conn.setRequestProperty("Cookie", cookies)
        return conn
    }
}

/**
 * Attestation — Web のログイン画面（wrapper-bridge.ts runAttestation）と同じ手順を
 * ネイティブで行う: チャレンジ取得 → 端末鍵で署名 → 検証 POST → kiosk_attest
 * Cookie を WebView の CookieManager へ入れる（WebView 側もそのまま使える）。
 */
internal object Attestation {
    fun run(context: Context): Boolean {
        return try {
            val challenge = PinSync.open("/api/kiosk/attest", "GET")
            val nonce = try {
                if (challenge.responseCode != 200) return false
                JSONObject(challenge.inputStream.bufferedReader().readText()).optString("nonce")
            } finally {
                challenge.disconnect()
            }
            if (nonce.isEmpty()) return false

            val bridge = KioskBridge(context)
            val envelope = JSONObject(bridge.deviceProfile(nonce))
            val body = JSONObject()
                .put("nonce", nonce)
                .put("publicKey", bridge.getPublicKey())
                .put("signature", envelope.getString("signature"))
                .put("profile", envelope.getString("profile"))
                .toString()
            val post = PinSync.open("/api/kiosk/attest", "POST")
            try {
                post.doOutput = true
                post.setRequestProperty("Content-Type", "application/json")
                post.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                if (post.responseCode != 200) return false
                val manager = CookieManager.getInstance()
                // ヘッダ名の大小は実装で揺れる（Android の実装は小文字で返すことがある）
                post.headerFields.entries
                    .filter { it.key?.equals("Set-Cookie", ignoreCase = true) == true }
                    .flatMap { it.value }
                    .forEach { manager.setCookie(BuildConfig.BASE_URL, it) }
                manager.flush()
                true
            } finally {
                post.disconnect()
            }
        } catch (e: Exception) {
            Log.d("KioskPin", "attest skipped: ${e.message}")
            false
        }
    }
}
