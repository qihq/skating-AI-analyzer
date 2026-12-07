import axios from "axios";

import type { MediaManifest, MediaSource, MediaStatus } from "../api/client";

export function hasSourceTime(video: HTMLVideoElement, manifest?: MediaManifest | null): boolean {
  const quality = new URL(video.currentSrc, window.location.href).searchParams.get("quality");
  return quality === "original" || (manifest?.sources.some(source => source.quality === quality &&
    source.status === "ready" && source.source_clock_verified === true) ?? false);
}

/** User-input action options; the server normalizes subtypes from the same table. */
export const ACTION_TYPES = ["跳跃", "旋转", "步法", "自由滑"] as const;

export const ACTION_SUBTYPES: Record<string, string[]> = {
  跳跃: ["未指定", "单跳", "连跳"],
  旋转: ["未指定", "直立旋转", "蹲转", "燕式旋转", "联合旋转", "飞旋"],
  步法: ["未指定", "步法序列", "燕式滑行", "螺旋线序列"],
  自由滑: ["节目片段"],
};

export function actionSubtypes(actionType: string): string[] {
  return ACTION_SUBTYPES[actionType] ?? ["未指定"];
}

export const MEDIA_STATUS_LABELS: Record<string, string> = {
  pending: "媒体排队中",
  processing: "媒体处理中",
  ready: "视频已保存，可回放",
  partial: "视频已保存（部分清晰度转码失败）",
  failed: "视频处理失败",
};

/** One sentence the page may show; never claims that an analysis finished. */
export function mediaStatusSentence(detail: {
  media_status?: MediaStatus | string | null;
  error_message?: string | null;
  error_code?: string | null;
}): string {
  switch (detail.media_status) {
    case "pending":
      return "视频已保存，正在排队处理媒体。处理好之前也能先看到原视频。";
    case "processing":
      return "视频已保存，媒体处理中。处理好之后可以切换清晰度，原视频可以先播放。";
    case "ready":
      return "视频已保存，可以回放。自动分析尚未开放，本页不会显示评分或骨架。";
    case "partial":
      return "视频已保存并可回放；部分清晰度转码失败，可以重试媒体处理。";
    case "failed":
      return `视频处理失败${detail.error_message ? `：${detail.error_message}` : "。"}视频文件已保留，可以重试媒体处理。`;
    default:
      return "正在读取视频状态。";
  }
}

export function mediaStatusTone(status?: string | null): "ok" | "busy" | "warn" | "bad" | "idle" {
  switch (status) {
    case "ready":
      return "ok";
    case "pending":
    case "processing":
      return "busy";
    case "partial":
      return "warn";
    case "failed":
      return "bad";
    default:
      return "idle";
  }
}

export function readySources(manifest?: MediaManifest | null): MediaSource[] {
  return (manifest?.sources ?? []).filter((source) => source.status === "ready" && Boolean(source.url));
}

export function readyQualityLabels(manifest?: MediaManifest | null): string[] {
  return readySources(manifest).map((source) => source.quality);
}

export function failedSources(manifest?: MediaManifest | null): MediaSource[] {
  return (manifest?.sources ?? []).filter((source) => source.status === "failed");
}

/** Readable message for an API failure; handles string and {code,message} details. */
export function describeRequestError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (!error.response && (error.code === "ERR_NETWORK" || error.code === "ECONNABORTED")) {
      return "连接断开，暂时无法确认结果。请重连后先刷新查看，避免重复上传或发送。";
    }
    const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === "string" && detail.trim()) {
      return detail;
    }
    if (detail && typeof detail === "object") {
      const code = String((detail as { code?: unknown }).code ?? "");
      const message = String((detail as { message?: unknown }).message ?? "").trim();
      if (message) {
        if (code === "media_runtime_unavailable") {
          return `服务器暂时不能处理视频（缺少 FFmpeg）：${message}`;
        }
        if (code === "media_source_missing") {
          return "视频源文件不可用，无法重试媒体处理。";
        }
        if (code === "media_busy") {
          return "媒体处理正在进行中，请稍后再试。";
        }
        return message;
      }
    }
    if (error.response?.status === 403) {
      return "当前版本未开放该功能（服务端已关闭），不是页面按钮问题。";
    }
    if (error.response?.status === 503) {
      return "服务暂时不可用，请稍后重试。";
    }
    return `请求失败（HTTP ${error.response?.status ?? "网络错误"}），请稍后重试。`;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "请求失败，请稍后重试。";
}
