import type { UserPreferencesDTO } from "@/types";

export const DEFAULT_PREFERENCES: UserPreferencesDTO = {
  theme: "dark",
  fontSize: 40,
  scrollSpeed: 38,
  lineSpacing: 1.5,
  textWidth: 78,
  textAlign: "left",
  mirrorMode: false,
  highlightLine: true,
  hideControlsWhileRecording: false,
  voiceScrollEnabled: false,
  preferredCamera: "user",
  preferredResolution: "1080p",
  preferredFps: 30,
  countdownDuration: 3,
  overlayOpacity: 0.55,
  overlayPosition: "top",
  defaultLayout: "overlay",
};

export const SAMPLE_SCRIPT_TITLE = "Welcome to PromptFlow (Sample Script)";

export const SAMPLE_SCRIPT_CONTENT = `Hey everyone, and welcome back!

Today I want to show you how I record clean, confident videos straight from my phone without memorizing a single line.

The secret is keeping your script right near the camera lens. When the words scroll naturally at your pace, your eye contact stays locked on the viewer—and your delivery feels relaxed instead of rehearsed.

Here are three quick tips before you hit record:

First, position the script close to the top of your screen, right beside the front-facing camera.

Second, slow the scrolling speed down slightly more than you think you need. Natural pauses make every message land better.

Third, adjust the font size so you can read effortlessly from arm's length without squinting.

Try pressing Play to test the teleprompter, or jump straight into the Recording Studio to capture your first take.

When you finish, hit Stop to preview, rename, and download your video right to your device.

You've got this—let's make something great!`;

export const APP_NAME = "PromptFlow";
export const MAX_SCRIPTS_PER_USER = 10;
export const APP_TAGLINE = "Your Words. Your Camera. Your Moment.";
export const APP_DESCRIPTION =
  "A smarter teleprompter for creators who want to record confidently, naturally, and without memorizing scripts.";
export const SESSION_COOKIE_NAME = "promptflow_session";
export const MAX_UPLOAD_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/ogg",
];
