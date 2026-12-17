package co.runforme.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {

    private static final String ALIAS =
        "runforme.session.key.v1";

    private static final String PREFS =
        "runforme.secure.session";

    private static final String ENTRY =
        "encrypted_token";

    private SharedPreferences storage() {
        return getContext().getSharedPreferences(
            PREFS, Context.MODE_PRIVATE
        );
    }

    private SecretKey getKey(boolean create)
        throws Exception {

        KeyStore store = KeyStore.getInstance(
            "AndroidKeyStore"
        );

        store.load(null);

        if (store.containsAlias(ALIAS)) {
            return (SecretKey) store.getKey(ALIAS, null);
        }

        if (!create) {
            throw new IllegalStateException(
                "Session key unavailable"
            );
        }

        KeyGenerator generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        );

        generator.init(
            new KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_ENCRYPT |
                KeyProperties.PURPOSE_DECRYPT
            )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(
                KeyProperties.ENCRYPTION_PADDING_NONE
            )
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build()
        );

        return generator.generateKey();
    }

    @PluginMethod
    public synchronized void saveToken(PluginCall call) {

        String token = call.getString("token");

        if (token == null ||
            token.isEmpty() ||
            token.length() > 16384) {

            call.reject("Invalid session credential");
            return;
        }

        try {
            Cipher cipher = Cipher.getInstance(
                "AES/GCM/NoPadding"
            );

            cipher.init(
                Cipher.ENCRYPT_MODE,
                getKey(true)
            );

            byte[] encrypted = cipher.doFinal(
                token.getBytes(StandardCharsets.UTF_8)
            );

            String value =
                Base64.encodeToString(
                    cipher.getIV(), Base64.NO_WRAP
                ) + ":" +
                Base64.encodeToString(
                    encrypted, Base64.NO_WRAP
                );

            if (!storage().edit()
                .putString(ENTRY, value).commit()) {

                throw new IllegalStateException(
                    "Session persistence failed"
                );
            }

            call.resolve();

        } catch (Exception error) {
            call.reject("Secure session save failed");
        }
    }

    @PluginMethod
    public synchronized void loadToken(PluginCall call) {

        try {
            String stored = storage().getString(
                ENTRY, null
            );

            JSObject result = new JSObject();

            if (stored == null) {
                result.put("hasToken", false);
                call.resolve(result);
                return;
            }

            String[] parts = stored.split(":", -1);

            if (parts.length != 2) {
                throw new IllegalStateException(
                    "Invalid session format"
                );
            }

            byte[] iv = Base64.decode(
                parts[0], Base64.NO_WRAP
            );

            byte[] encrypted = Base64.decode(
                parts[1], Base64.NO_WRAP
            );

            Cipher cipher = Cipher.getInstance(
                "AES/GCM/NoPadding"
            );

            cipher.init(
                Cipher.DECRYPT_MODE,
                getKey(false),
                new GCMParameterSpec(128, iv)
            );

            String token = new String(
                cipher.doFinal(encrypted),
                StandardCharsets.UTF_8
            );

            result.put("hasToken", true);
            result.put("token", token);

            call.resolve(result);

        } catch (Exception error) {
            call.reject("Secure session unavailable");
        }
    }

    @PluginMethod
    public synchronized void clearToken(PluginCall call) {

        try {
            KeyStore store = KeyStore.getInstance(
                "AndroidKeyStore"
            );

            store.load(null);

            if (store.containsAlias(ALIAS)) {
                store.deleteEntry(ALIAS);
            }

            if (!storage().edit()
                .remove(ENTRY).commit()) {

                throw new IllegalStateException(
                    "Session removal failed"
                );
            }

            call.resolve();

        } catch (Exception error) {
            call.reject("Secure session removal failed");
        }
    }
}
