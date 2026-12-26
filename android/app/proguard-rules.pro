# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# Note: minifyEnabled is intentionally kept false for Android release builds.
# The commented rules below serve as a ready-to-enable baseline if R8 shrinking
# or obfuscation is enabled in the future.

# --- Reference baseline for future R8 enablement (currently inactive) ---
# -keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,JavascriptInterface
# -keepattributes SourceFile,LineNumberTable
#
# # Capacitor core & reflection-based plugin dispatch
# -keep class com.getcapacitor.** { *; }
# -keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
# -keepclassmembers class * extends com.getcapacitor.Plugin {
#     @com.getcapacitor.PluginMethod public *;
# }
# -keepclassmembers class * {
#     @android.webkit.JavascriptInterface <methods>;
# }
#
# # Quadrant native entry points
# -keep class app.quadrant.android.MainActivity { *; }
# -keep class app.quadrant.android.QuadrantDevicePlugin { *; }
#
# # Installed Capacitor plugins & FileProvider
# -keep class com.capacitorjs.plugins.app.** { *; }
# -keep class com.capacitorjs.plugins.localnotifications.** { *; }
# -keep class androidx.core.content.FileProvider { *; }
