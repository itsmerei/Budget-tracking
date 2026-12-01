package com.ledgerbudget.tracker;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "LedgerBackup")
public class LedgerBackupPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String json = call.getString("json");
        if (json == null) {
            call.reject("Missing backup data");
            return;
        }
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("filename", "ledger-backup.json"));
        startActivityForResult(call, picker, "writeBackup");
    }

    @ActivityCallback
    private void writeBackup(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Intent data = result.getData();
        if (data == null || data.getData() == null) {
            call.reject("Missing backup destination");
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
            if (output == null) throw new IOException("Could not open backup destination");
            output.write(call.getString("json").getBytes(StandardCharsets.UTF_8));
        } catch (IOException | SecurityException exception) {
            call.reject("Could not write backup", exception);
            return;
        }
        call.resolve(new JSObject().put("saved", true));
    }
}
