package com.yaykhae.autorecap;

import com.arthenica.ffmpegkit.FFmpegKit;
import com.arthenica.ffmpegkit.ReturnCode;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeFFmpeg")
public class NativeFFmpegPlugin extends Plugin {
    @PluginMethod
    public void execute(PluginCall call) {
        String command = call.getString("command");
        if (command == null || command.trim().isEmpty()) {
            call.reject("FFmpeg command is required");
            return;
        }
        FFmpegKit.executeAsync(command, session -> {
            ReturnCode returnCode = session.getReturnCode();
            JSObject ret = new JSObject();
            ret.put("returnCode", returnCode != null ? returnCode.getValue() : -1);
            ret.put("output", session.getOutput());
            call.resolve(ret);
        });
    }
}
