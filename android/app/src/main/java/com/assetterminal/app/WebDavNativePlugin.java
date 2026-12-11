package com.assetterminal.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;

@CapacitorPlugin(name = "WebDavNative")
public class WebDavNativePlugin extends Plugin {
    private static final ExecutorService EXECUTOR = Executors.newCachedThreadPool();

    @PluginMethod
    public void request(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("Missing url");
            return;
        }

        String method = call.getString("method", "GET").toUpperCase();
        JSObject headers = call.getObject("headers", new JSObject());
        String bodyStr = call.getString("body", null);
        int timeoutMs = call.getInt("timeoutMs", 8000);

        EXECUTOR.execute(() -> {
            try {
                OkHttpClient client = new OkHttpClient.Builder()
                        .connectTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                        .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                        .writeTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                        .build();

                Request.Builder builder = new Request.Builder().url(url);
                String contentType = "application/json; charset=utf-8";

                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    String val = headers.getString(key);
                    if (val != null) {
                        builder.addHeader(key, val);
                        if ("content-type".equalsIgnoreCase(key)) {
                            contentType = val;
                        }
                    }
                }

                RequestBody requestBody = null;
                if (bodyStr != null) {
                    requestBody = RequestBody.create(
                            bodyStr.getBytes(StandardCharsets.UTF_8),
                            MediaType.parse(contentType)
                    );
                }

                builder.method(method, requestBody);

                try (Response response = client.newCall(builder.build()).execute()) {
                    ResponseBody respBody = response.body();
                    String respText = respBody != null ? respBody.string() : "";

                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    result.put("body", respText);
                    call.resolve(result);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "WebDAV request failed", e);
            }
        });
    }
}
